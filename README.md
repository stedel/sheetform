# Sheetform

Turn a folder of pictures into a print-ready grid PDF or a set of JPG pages. Pictures are processed in your browser and aren't uploaded.

## Run locally

With Node.js 22.12 or later and pnpm installed:

```sh
pnpm install
pnpm dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`).

1. Choose **DIN A4**, **DIN A3 (297 × 420 mm)**, **100 × 150 mm** photo paper, or enter your own page dimensions. Click **⇄** between the page dimensions to switch between portrait and landscape.
2. Choose a picture size preset (up to **210 × 297 mm**) or enter custom dimensions. The defaults are **65 × 90 mm** pictures, **3 mm** page margin, and **2 mm** each for padding and spacing. Padding is measured inward from each edge of the box; spacing is the gap between boxes. Pictures keep their aspect ratio and aren't cropped. To use one large picture per page, choose **Fit to page · keep text** or **Fit to page · remove text**. Both resize the picture box to fit the printable area without changing the margins, padding, or spacing. The second option also clears collection text and switches off picture details.
3. Optionally add **Collection text** at the top of every page. It can overlap cut guides and never shifts the grid. For edge-to-edge prints, leave a little padding if you want to keep the text off the photos. Crop marks run from the surrounding white space to each photo's actual corners, not the grid box. Marks may shorten or disappear where there isn't room; add padding or spacing to give them more room. **Flip to fit** rotates photos by 90° when that makes them fit their box better. It also swaps the box width and height if that gets more boxes onto the page. It does not mirror photos.
4. **Show picture details** is on by default when padding or a page margin is set. Captions show the filename and the oldest available EXIF or file last-modified date and time. A `(?)` marks a timestamp from the file rather than EXIF. Browsers do not provide file creation dates. Captions use existing blank space above or below a photo without changing its size or position. If a caption doesn't fit, add padding or spacing.
5. Choose a folder or individual pictures. The app sorts pictures by filename (or by relative path for a folder), in natural numeric order. Use the arrows to check each page, then export one PDF or a ZIP with one numbered JPG per page.

Select a photo in the preview to edit it. Drag in **Move** mode to reposition it, or use the **Size** and **Turn** sliders to resize or rotate it. You can enter an exact angle in degrees relative to the automatic orientation. In **Crop** mode, drag a rectangle. When you release, the selection zooms to fill the padded cell without stretching; edges may be trimmed to fit. Reopen **Crop** to see the unzoomed image and redraw the selection. Each adjustment has its own reset, and **Reset picture** clears all edits without changing the source file. Both exports use the edited result.

To skip a photo, select it and choose **Exclude from output** on the selection rectangle or in the edit panel. Excluded photos move to preview-only pages after the printable pages and are left out of both PDF and JPG export. Use the excluded-photos shortcut or the page arrows to find them. Select one and choose **Restore to output** to put it back in its original order with its edits intact.

Both formats use the previewed layout. Pages are rasterized at up to 300 dpi; very large sheets use a lower resolution. Use the PDF for exact physical page dimensions and print at **Actual size / 100%**, not **Fit to page**. Leave enough margin for your printer's non-printable edges.

## Checks and build

```sh
pnpm test
pnpm build
```

The production build goes into `dist/` and can be served by a static web server.

## Deploy to GitHub Pages

In the GitHub repository, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**. Pushes to `main` then run the tests, build the app, and publish it. You can also run **Deploy to GitHub Pages** manually from the **Actions** tab.
