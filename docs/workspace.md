
# The FViewer Workspace

FViewer is designed to feel like a modern desktop application right in your browser, with both dark and light themes.
It keeps your tools organized and your screen uncluttered, so the focus remains entirely on your data. 

You can switch between **dark** and **light** themes from the **View** menu. Your choice is saved and remembered across sessions.

Here is a quick tour of the main workspace and how to use it.

## 1. The General Layout
When you open a file, the screen is divided into a few key areas:

-   **The Top Menubar:** Your main controls for opening files, changing view settings, header editing, saving files, and searching catalogs. The current FViewer version is shown at the bottom of the **File** menu.
-   **The Left Sidebar (HDU Explorer):** Shows the contents of your current file. Toggle it from **View > HDU Explorer**; on narrow screens it opens as an overlay. Use the mobile **HDUs** menu to select an extension.
-   **The Center Workspace:** The main area where your images and tables are displayed.
-   **The Right Sidebar (Plotter):** A collapsible panel for making quick graphs of your data. Toggle it from **View > Plots** or the plot icon on desktop.

### Opening files

Use **File > Open** to browse the FViewer workspace. For a server started with
`FVIEWER_ALLOWED_DIRS`, the file picker also provides each configured directory
as a separate location. Multiple directories are separated with `:` on
macOS/Linux and `;` on Windows. The command-line form also accepts an absolute
file path, for example `fviewer /data/observations/m51.fits`; the file's parent
directory is then available for that server session.

The browser cannot navigate above the workspace or an allowed directory, and
paths outside those locations cannot be opened.

## 2. Navigating FITS Files (The Left Sidebar)
A single FITS file often contains multiple pieces of data—such as a primary image, other images, data tables—all bundled together. These are called **HDUs** (Header Data Units). 

- When you load a file, the **Left Sidebar** lists every HDU inside it. 
- Click on an **Image HDU** to load the image to the center workspace.
- Click on a **Table HDU** (or a Binary Table) to view the table data.

## 3. The Center Workspace: Images
When viewing an image, FViewer uses your computer's graphics hardware to keep things fast and smooth, even for large files.

-   **Moving Around:** Click and drag to pan across the image. Use your mouse wheel or trackpad to zoom in and out. Use **View > Reset View** to return to the default zoom and position (this option is only available when an image is displayed).
-   **Adjusting Colors:** Change the **Colormap** or **Stretch** (Linear, Log, Sqrt, Asinh) from the menubar. FViewer includes several DS9-style color maps, and you can invert any map.
-   **Colorbar:** The colorbar appears beside the image or below it on narrow screens. Right-drag horizontally to adjust bias and vertically to adjust contrast. The limits stay fixed; the color transitions move. Use the reset button to restore the selected stretch.
-   **Coordinates (WCS):** As you move your mouse over the image, look at the bottom status bar. If your FITS file has coordinate information, FViewer will display the Right Ascension (RA) and Declination (Dec) of your cursor in real-time.
-   **Data Cubes:** If you open a multi-dimensional image (like a data cube with multiple color bands or velocity slices), a slider will automatically appear, allowing you to scrub through the different layers.

![A screenshot of the FViewer workspace](images/fviewer.png)

## 4. The Center Workspace: Tables
If you select a table HDU, or load a catalog (like a VOTable), it opens in the center workspace.

*   **Massive Catalogs:** You can smoothly scroll through catalogs with hundreds of thousands of rows. The viewer only loads what you are looking at, so your browser won't freeze.
*   **Go to Row:** Enter a 1-based FITS row number to jump directly to it, including rows beyond the browser's native scroll range. If a search is active, the row must appear in the current results.
*   **Nested Arrays:** Sometimes, a single cell in a FITS table contains an entire list of numbers (an array or vector). Instead of cluttering the screen with a massive wall of text, FViewer displays an interactive button in that cell. Click it to open a quick popup window where you can scroll through and inspect the nested data.

!!! tip
    If you are not seeing the 'Catalogs' menu, it generally means you are using the static (browser-only) FViewer version.
    Install the full version using `pip` to be able to use all features.


## 5. Split-Screen and Linking
If you are working with both an image and a catalog at the same time (for example, comparing an observation to a known catalog of sources), FViewer will automatically split the center workspace down the middle to show both.

These views are **linked**. 

*   If you click a source on the image, the table will instantly jump to the corresponding row and highlight it. 
*   If you click a row in the table, the image will center on that specific object.

## 6. Plotting (The Right Sidebar)
Sometimes you need to visualize the data in a table—like plotting two columns of the table.

Choose **View > Plots** or click the plot icon in the top right corner on desktop to open the Right Sidebar.

*   Choose scatter, line, 1D histogram, 2D heatmap, or CDF/CCDF plots.
*   Scatter and line plots can show multiple columns, with an optional second Y axis. Row Number is available as an axis or series; one-column tables default to plotting values against row number.
*   Heatmaps have adjustable X/Y bins and color maps. You can also plot a row range or random sample.
*   Select an image region to plot a histogram of its pixel values.
