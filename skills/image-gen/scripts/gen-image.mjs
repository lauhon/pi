#!/usr/bin/env node
// Azure OpenAI gpt-image CLI: text-to-image, or image edits with reference images.
// Single:  gen-image.mjs --prompt "..." [--ref a.png ...] [--size wide] [--out out.png]
// Batch:   gen-image.mjs --jobs jobs.json [--only id-prefix ...] [--force]
// Node 18+, no dependencies. Credentials: see SKILL.md.
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, extname, isAbsolute, join, resolve } from "node:path";

const SIZES = { wide: "1536x1024", tall: "1024x1536", square: "1024x1024", auto: "auto" };
const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

function parseArgs(argv) {
	const o = { refs: [], only: [] };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		const v = () => {
			const x = argv[++i];
			if (x === undefined) throw new Error(`${a} needs a value`);
			return x;
		};
		if (a === "--prompt") o.prompt = v();
		else if (a === "--prompt-file") o.promptFile = v();
		else if (a === "--ref") o.refs.push(v());
		else if (a === "--size") o.size = v();
		else if (a === "--quality") o.quality = v();
		else if (a === "--background") o.background = v();
		else if (a === "--format") o.format = v();
		else if (a === "--n") o.n = Number(v());
		else if (a === "--out") o.out = v();
		else if (a === "--jobs") o.jobs = v();
		else if (a === "--only") o.only.push(v());
		else if (a === "--concurrency") o.concurrency = Number(v());
		else if (a === "--env") o.env = v();
		else if (a === "--force") o.force = true;
		else if (a === "--dry-run") o.dry = true;
		else if (a === "-h" || a === "--help") o.help = true;
		else throw new Error(`unknown argument ${a}`);
	}
	return o;
}

const exists = (p) => access(p).then(() => true, () => false);

async function loadEnv(explicit) {
	const candidates = [explicit, process.env.AZURE_IMAGE_ENV, join(homedir(), ".config/azure-images/azure.env"), join(homedir(), ".config/soapbox-images/azure.env")].filter(Boolean);
	const fromProcess = { AZURE_IMAGE_BASE: process.env.AZURE_IMAGE_BASE, AZURE_IMAGE_DEPLOYMENT: process.env.AZURE_IMAGE_DEPLOYMENT, AZURE_IMAGE_API_KEY: process.env.AZURE_IMAGE_API_KEY };
	if (fromProcess.AZURE_IMAGE_BASE && fromProcess.AZURE_IMAGE_DEPLOYMENT && fromProcess.AZURE_IMAGE_API_KEY) return { ...fromProcess, file: "environment" };
	for (const file of candidates) {
		if (!(await exists(file))) continue;
		const env = Object.fromEntries(
			(await readFile(file, "utf8"))
				.split("\n")
				.map((l) => l.replace(/^\s*export\s+/, ""))
				.filter((l) => l.includes("=") && !l.trimStart().startsWith("#"))
				.map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "")]),
		);
		if (env.AZURE_IMAGE_BASE && env.AZURE_IMAGE_DEPLOYMENT && env.AZURE_IMAGE_API_KEY) return { ...env, file };
		throw new Error(`${file} lacks AZURE_IMAGE_BASE, AZURE_IMAGE_DEPLOYMENT or AZURE_IMAGE_API_KEY`);
	}
	throw new Error(`no credentials found; looked in ${candidates.join(", ")}`);
}

async function generate(env, job, baseDir, force, dry) {
	const out = resolve(baseDir, job.out);
	if (!force && (await exists(out))) return `${job.id}: skipped, ${out} exists (use --force)`;
	const size = SIZES[job.size ?? "square"] ?? job.size;
	const refs = (job.refs ?? []).map((r) => (isAbsolute(r) ? r : resolve(baseDir, r)));
	for (const r of refs) if (!(await exists(r))) throw new Error(`reference not found: ${r}`);
	if (refs.length > 16) throw new Error("at most 16 reference images");
	const n = job.n ?? 1;
	const params = { model: env.AZURE_IMAGE_DEPLOYMENT, prompt: job.prompt, size, quality: job.quality ?? "high", n };
	if (job.background) params.background = job.background;
	if (job.format) params.output_format = job.format;
	if (dry) return `${job.id}: dry run, ${refs.length ? "edits" : "generations"} ${size} ${params.quality} refs=${refs.length} -> ${out}\n${job.prompt}`;

	const base = env.AZURE_IMAGE_BASE.replace(/\/+$/, "");
	const started = Date.now();
	let res;
	if (refs.length) {
		const form = new FormData();
		for (const [k, v] of Object.entries(params)) form.append(k, String(v));
		for (const r of refs) form.append("image[]", new Blob([await readFile(r)], { type: MIME[extname(r).toLowerCase()] ?? "image/png" }), r.split("/").pop());
		res = await fetch(`${base}/images/edits`, { method: "POST", headers: { "api-key": env.AZURE_IMAGE_API_KEY }, body: form });
	} else {
		res = await fetch(`${base}/images/generations`, {
			method: "POST",
			headers: { "api-key": env.AZURE_IMAGE_API_KEY, "content-type": "application/json" },
			body: JSON.stringify(params),
		});
	}
	const body = await res.text();
	if (!res.ok) throw new Error(`HTTP ${res.status} ${body.slice(0, 500)}`);
	const data = JSON.parse(body).data ?? [];
	if (!data.length || !data[0].b64_json) throw new Error(`no image in response: ${body.slice(0, 300)}`);
	await mkdir(dirname(out), { recursive: true });
	const written = [];
	for (let i = 0; i < data.length; i++) {
		const p = data.length === 1 ? out : out.replace(/(\.\w+)?$/, (ext) => `-${i + 1}${ext || ".png"}`);
		await writeFile(p, Buffer.from(data[i].b64_json, "base64"));
		written.push(p);
	}
	return `${job.id}: ok ${((Date.now() - started) / 1000).toFixed(0)} s -> ${written.join(", ")}`;
}

const HELP = `gen-image.mjs: Azure gpt-image text-to-image and reference-image edits
  --prompt TEXT | --prompt-file FILE   prompt (single mode)
  --ref FILE                          reference image, repeatable (switches to /images/edits)
  --size wide|tall|square|auto|WxH    default square (1024x1024)
  --quality low|medium|high           default high
  --background transparent|opaque|auto
  --format png|jpeg|webp
  --n N                               images per prompt, files get -1, -2 suffixes
  --out FILE                          default ./image-<timestamp>.png
  --jobs FILE                         batch JSON, see SKILL.md
  --only PREFIX                       batch: only job ids starting with PREFIX, repeatable
  --concurrency N                     batch: parallel requests, default 3
  --force                             overwrite existing outputs
  --dry-run                           print what would be sent, no request
  --env FILE                          credentials file`;

const o = parseArgs(process.argv.slice(2));
if (o.help) {
	console.log(HELP);
	process.exit(0);
}

let jobs;
let baseDir = process.cwd();
if (o.jobs) {
	const file = resolve(o.jobs);
	baseDir = dirname(file);
	const spec = JSON.parse(await readFile(file, "utf8"));
	const d = spec.defaults ?? {};
	baseDir = d.baseDir ? resolve(baseDir, d.baseDir) : baseDir;
	const style = [d.style].flat().filter(Boolean).join("\n\n");
	jobs = (spec.jobs ?? [])
		.filter((j) => !o.only.length || o.only.some((p) => j.id.startsWith(p)))
		.map((j) => ({
			...d,
			...j,
			refs: j.refs ?? d.refs ?? [],
			prompt: [j.prompt, j.style ?? style].filter(Boolean).join("\n\n"),
			out: j.out ?? join(d.outDir ?? ".", `${j.id}.${j.format ?? d.format ?? "png"}`),
		}));
	if (!jobs.length) throw new Error("no jobs selected");
} else {
	const prompt = o.prompt ?? (o.promptFile ? await readFile(o.promptFile, "utf8") : undefined);
	if (!prompt) {
		console.error(HELP);
		process.exit(2);
	}
	jobs = [{ id: "image", prompt, refs: o.refs, size: o.size, quality: o.quality, background: o.background, format: o.format, n: o.n, out: o.out ?? `image-${Date.now()}.${o.format ?? "png"}` }];
}
for (const j of jobs) {
	for (const k of ["size", "quality", "background", "format", "n"]) if (o[k] !== undefined && o.jobs) j[k] = o[k];
}

const env = o.dry ? { AZURE_IMAGE_DEPLOYMENT: "(dry run)" } : await loadEnv(o.env);
const queue = [...jobs];
let failed = 0;
await Promise.all(
	Array.from({ length: Math.max(1, Math.min(o.concurrency ?? 3, jobs.length)) }, async () => {
		while (queue.length) {
			const job = queue.shift();
			try {
				console.log(await generate(env, job, baseDir, o.force, o.dry));
			} catch (e) {
				failed++;
				console.log(`${job.id}: error ${e.message}`);
			}
		}
	}),
);
process.exitCode = failed ? 1 : 0;
