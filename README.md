# FViewer: Quickstart Guide

Welcome to **FViewer**, a modern, browser-based astronomical FITS file viewer designed to replace traditional desktop tools like `fv` and `ds9`. 

FViewer provides a fast, hardware-accelerated web UI combined with a powerful bidirectional Python API, allowing you to control the viewer and extract data directly from your Jupyter Notebooks.

## Installation & Setup

Ensure you have FViewer installed in your current Python environment:

```bash
pip install fviewer
```

Start the FViewer backend server and UI in your terminal (or it may be auto-started by your JupyterHub environment):
```bash
fviewer
```
This will automatically open a browser window to the application at `http://127.0.0.1:8000`.

You specify custom host and port by passing them to the command line.

Use `-v` or `--version` to print the installed FViewer version:

```bash
fviewer --version
```

Calling `fviewer` with a file name will load it automatically. The path may be
relative or absolute; when an external file is supplied, its parent directory
is available in the File browser for that server session.

### Files outside the workspace

The server normally confines file browsing and file loading to the workspace
directory (the directory where FViewer was started, or `FVIEWER_WORKSPACE` if
set). To make additional directories available, set `FVIEWER_ALLOWED_DIRS`
before starting FViewer. Separate multiple directories with the platform path
separator (`:` on macOS/Linux, `;` on Windows):

```bash
FVIEWER_ALLOWED_DIRS=/data/observations:/data/catalogs fviewer
```

On Windows, use:

```bash
set FVIEWER_ALLOWED_DIRS=C:\data\observations;C:\data\catalogs
fviewer
```

Only the configured directories and their descendants are exposed. Paths are
resolved before access checks, so parent-directory traversal and symlink paths
outside an allowed directory remain blocked.

---

## Python API Tutorial

The easiest way to use FViewer is alongside a Jupyter Notebook. This allows you to load files, adjust image parameters, and retrieve drawn regions programmatically.

### 1. Connect to the Viewer
First, import the client and connect it to your open browser tab.

```python
from fviewer import FViewer

# Initialize the client (defaults to localhost:8000)
viewer = FViewer()

# Block execution until the browser tab is open and connected
viewer.wait_for_ready(timeout=15)
```

### 2. Load a FITS File
Use the `load_file` method to open a FITS file. Relative paths are resolved
from the FViewer workspace. Absolute paths can be loaded when their directory
is allowed by `FVIEWER_ALLOWED_DIRS` (or when the file was supplied as the
optional path to the `fviewer` command).

```python
# Loads the file into the UI and automatically displays the Primary HDU
viewer.load_file("data/m51_chandra.fits")
```

### 3. Adjust Image Settings
You can easily adjust the image scaling and colormap to highlight different features in your astronomical data.

```python
# Check current settings
print("Current Colormap:", viewer.get_colormap())

# Apply a new stretch and colormap
viewer.set_stretch("log")
viewer.set_colormap("plasma") # Options: 'gray', 'heat', 'cool', 'rainbow', 'standard', 'aips0',
                              #          'bb', 'blue', 'green', 'red', 'hsv', 'plasma'
```

### 4. Programmatic Regions
You can push mathematical regions from your Python code directly to the FViewer canvas.

```python
# Draw a red circle at Pixel X=500, Y=500 with a radius of 50
viewer.add_circle(x=500, y=500, radius=50, color="#ff0000")

# Draw an elliptical background region
viewer.add_ellipse(
    x=450, y=450, rx=100, ry=50, 
    angle=45, color="#00ffff", 
    is_background=True
)
```

### 5. Extracting Data Back to Jupyter
If you draw regions manually using your mouse in the FViewer UI, you can instantly pull those coordinates back into Python for analysis.

```python
# Retrieve all drawn regions in World Coordinate System (RA/Dec)
regions = viewer.get_regions(format="fk5")

for reg in regions:
    print(f"Type: {reg['type']}, RA: {reg['ra']:.5f}, Dec: {reg['dec']:.5f}")

# Save the current UI regions to a DS9-compatible .reg file on disk
viewer.save_regions("my_science_regions.reg", format="fk5")
```

---

## User Interface Overview

If you prefer to work manually, the FViewer UI is designed like a compact Desktop IDE:

* **Left Sidebar (HDU List):** Shows all extensions in your FITS file. Toggle it from **View > HDU Explorer**; on mobile it opens as an overlay, while the **HDUs** menu selects extensions. Clicking an `IMAGE` extension opens the image viewer. Clicking a `BINTABLE` extension opens the massive-scale Virtual Table.
* **Image Viewer:** 
  * **Pan/Zoom:** Use your mouse wheel to zoom in/out natively. Click and drag to pan around the image.
  * **Colorbar and manual stretch:** The intensity colorbar appears beside the image, or below it on narrow screens. Right-drag horizontally to adjust bias and vertically to adjust contrast; the colorbar limits stay fixed while its color transitions move. Use the reset button on the colorbar to restore the selected stretch.
  * **Regions:** Use the `Regions` dropdown to select drawing tools (Circle, Box, Ellipse, Annulus). Click and drag on the image to draw. Select a region and press `Delete` to remove it.
  * **Status Bar:** Look at the bottom of the screen to see real-time Pixel coordinates, Flux values, and WCS (RA/Dec) coordinates.
* **Virtual Table:** Rows load on demand as you scroll. Use **Go to row** to jump directly to a 1-based FITS row number, even beyond the browser's native scroll range. Double-click a cell to edit it.
* **Right Sidebar (Plotter):** Toggle it from **View > Plots** or the plot icon on desktop to create scatter and line plots, 1D histograms, 2D heatmaps, and cumulative/complementary cumulative distribution plots from table columns. Overlay multiple Y columns with an optional second Y axis.
  Row numbers can be plotted as axes or series in scatter, line, and heatmap plots. Heatmaps offer adjustable X/Y bins and colormaps; image regions can still be used for pixel-intensity histograms.
