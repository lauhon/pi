---
name: drawio
description: Use when creating, editing, laying out or exporting a draw.io diagram (.drawio, .drawio.png/svg/pdf), or when the user mentions draw.io or architecture/flow diagrams as files.
---

# draw.io diagrams

Adapted from the official skill in [jgraph/drawio-mcp](https://github.com/jgraph/drawio-mcp/tree/main/plugins/claude-code/skills/drawio). Two tools, used together:

- **Local MCP server** `drawio` (`@drawio/mcp`, installed with `volta install @drawio/mcp`, configured in `~/.pi/agent/mcp.json`; update with the same command), called from codemode as `mcp__drawio__*`. Run `await describeNamespace("mcp__drawio")` once per session for the exact tool names and schemas.
- **draw.io Desktop CLI** for Mermaid conversion, ELK layout and PNG/SVG/PDF export:
  `DRAWIO="/Applications/draw.io.app/Contents/MacOS/draw.io"`. Call the binary inside the `.app`; a symlink dies with `Unable to find helper app`.

## Where diagrams live

Decide per session, and say which one you picked:

- **The repo you work in**, when the diagram documents that repo (for example `docs/`). Link it from the doc that explains it. Repo writing rules apply.
- **`~/Workspace/drawio/`**, for scratch, comparison and design-exploration diagrams that span repos or are not ready for a repo. `gen.py` there generates the SQS design pages from one slot map. To change those pages, edit `gen.py` and rerun it, so all pages keep the same layout. Don't hand-edit them.

Before you create a file, list the target folder. An existing diagram on the topic gets a new page or an edit, not a second file.

## MCP tools

| Need | Tool |
|---|---|
| Show a diagram in the browser editor | `open_drawio_xml` / `open_drawio_mermaid` (returns the URL and opens it) |
| New `.drawio` file | `create_drawio_file` (never overwrites; the folder must exist) |
| Read or change one page of an existing file | `list_pages`, then `get_page` / `set_page` |
| Cloud, AWS or brand icons | `search_shapes`, one query per icon (`aws4 lambda`, `aws4 sqs`). Never guess `mxgraph.*` names |
| Layers, tables, tags, dark mode | `get_drawio_reference` with `format: "xml"` |

- Always pass **absolute paths**. The server resolves relative paths against its own working folder, not the session's.
- `create_drawio_file` and `open_drawio_xml` repair and normalize the XML. They take `postLayout: "elk"` (plus `direction`) for flow and tree diagrams, or `routing: "libavoid"` to route edges around hand-placed shapes.
- `set_page` replaces one page with a single `<mxGraphModel>`. Other pages stay untouched. Use it instead of rewriting a multi-page file.
- A link from `open_drawio_*` always opens a new, untitled diagram. It never changes a saved file.

## Authoring: Mermaid or XML

- **Mermaid** for standard types: flowchart, sequence, class, state, ER, gantt, C4. Read `get_drawio_reference` (`format: "mermaid"`) before the first Mermaid diagram. To get a file: write `name.mmd`, run `"$DRAWIO" -x -f xml -o name.drawio name.mmd`, then delete the `.mmd`.
- **XML** for AWS shapes, exact positions, or a style that has to match existing pages. Rules:
  - The skeleton is `<mxGraphModel adaptiveColors="auto"><root><mxCell id="0"/><mxCell id="1" parent="0"/>…</root></mxGraphModel>`.
  - No XML comments. Escape `&amp; &lt; &gt; &quot;` in attributes. Every `id` is unique.
  - Every edge has `<mxGeometry relative="1" as="geometry"/>` as a child.
  - Children of a container use `parent="<container id>"` and coordinates relative to it.
  - Follow the existing files' style (colors, sizes, fonts) when you add to them. Read a page with `get_page` first.

## CLI: layout and export

```bash
"$DRAWIO" -x -f xml --layout verticalFlow -o d.drawio d.drawio      # in-place ELK layout
"$DRAWIO" -x -f xml --layout libavoid -o d.drawio d.drawio          # reroute edges only
"$DRAWIO" -x -f png -e -b 10 -o d.drawio.png d.drawio               # export, XML embedded
"$DRAWIO" -x -f svg -e -b 10 -p 2 -o d.drawio.svg d.drawio          # page 2 (1-based)
"$DRAWIO" -x -f pdf -a -o d.drawio.pdf d.drawio                     # all pages
```

- Layout presets: `verticalFlow`, `horizontalFlow`, `verticalTree`, `horizontalTree`, `radialTree`, `organic`. A JSON array gives custom ELK options, for example `[{"layout":"elkLayered","config":{"elk.direction":"RIGHT"}}]`.
- Don't run a layout on Mermaid output or on `gen.py` pages. Both are already placed.
- Exports use double extensions (`name.drawio.png`). `-e` keeps them editable in draw.io.
- `--normalize` repairs edge parents, missing geometries and clipped containers before export.
- `GPU process isn't usable`: add `--disable-gpu`.

## Check and hand over

1. Export the changed page to PNG and look at it with `read` before you report. Check for overlapping labels, edges crossing boxes and clipped text.
2. Open the result with `open <file>`, unless the user only wants the file.
3. Report the absolute path, plus the export path if there is one.
