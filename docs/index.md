# Getting Started with FViewer

Welcome to FViewer! 

FViewer is a modern, fast, and interactive viewer for astronomical
FITS files and catalogs. If you have ever used traditional desktop
tools like `ds9`, `js9` or `fv`, FViewer may feel familiar,
but with a major upgrade: it runs directly in your web browser
and connects seamlessly to your Python code.
FViewer started primarily as a replacement for the HEASARC's `fv` tool,
but quickly evolved to more features.


Whether you are a student inspecting your very first telescope image,
or a researcher exploring massive data cubes and cross-matching remote catalogs,
FViewer is designed to stay out of your way and let you focus on the data.

## Key Features

*   **Image Viewing:** Load FITS images, choose from a range of color maps, and adjust the stretch. Use the colorbar to change contrast and bias.
*   **Data Tables:** Scroll through large catalogs and binary tables.
*   **Interactive Plotting:** Create scatter and line plots, histograms, heatmaps, and CDF/CCDF plots from table data. Row numbers can be plotted too.
*   **Region Drawing:** Draw, edit, save, and load standard DS9-style regions (circles, boxes, polygons, etc.).
*   **Catalog Overlays:** Search remote archives (like HEASARC) using ADQL, load VOTables, and overlay the sources directly onto the active image.
*   **Python & Jupyter Ready:** Control the viewer, load files, and extract data back into your Jupyter Notebook using a clean, simple Python API.

![A screenshot of the FViewer workspace](images/fviewer.png)

---

## Installation

You can install FViewer on your computer using Python's package manager, `pip`.
Currently supported for all python version higher than 3.10.

Open your terminal and run:

```bash
pip install fviewer
```

## Running FViewer

FViewer can be used in two different ways depending on your needs:

### 1. The Full Experience
To get the most out of FViewer—including the ability to query catalogs, use with python,
you should install it and start it via the terminal.

Simply type:

```bash
fviewer
```

Pass the `-h` or `--help` option to see other command line options. Use `-v`
or `--version` to print the installed FViewer version. You can pass a file
name to open and control the host, port or browser behavior.

```bash
fviewer --version
```

This command starts a lightweight, secure local server and will automatically open FViewer in your default web browser
(usually at `http://localhost:8000`). From there, you can use the **File** menu to browse the server workspace and open FITS files.

#### Opening files outside the workspace

The file browser is restricted to the workspace by default. You can explicitly
allow additional directories with `FVIEWER_ALLOWED_DIRS`:

```bash
FVIEWER_ALLOWED_DIRS=/data/observations:/data/catalogs fviewer
```

Use `;` instead of `:` between directories on Windows. The File menu shows the
workspace and each allowed directory as separate locations. You can also pass
an absolute file path to `fviewer`; its parent directory is temporarily made
available to the browser for that server session:

```bash
fviewer /data/observations/m51.fits
```

Only allowed directories and their descendants can be listed or read. Paths
outside those boundaries are rejected.

#### Running on a remote machine

You can run FViewer on a remote machine and access it from your local browser
through an SSH tunnel. Start FViewer on the remote machine with a fixed port
and disable automatic browser launching:

```bash
fviewer --no-browser --host 127.0.0.1 --port 8000 /data/observations/m51.fits
```

Leave that process running. In a second terminal on your local machine, create
an SSH tunnel that forwards a local port to the remote FViewer port:

```bash
ssh -N -L 8000:127.0.0.1:8000 user@remote-host
```

Then open [http://127.0.0.1:8000](http://127.0.0.1:8000) in your local
browser. The FITS file is read by the remote FViewer server; only the web
interface is accessed through the SSH tunnel. If local port `8000` is already
in use, choose another local port, for example:

```bash
ssh -N -L 9000:127.0.0.1:8000 user@remote-host
```

and open [http://127.0.0.1:9000](http://127.0.0.1:9000) instead. Keep both the
remote FViewer process and the SSH tunnel running while you use the viewer.

### 2. Browser-Only Mode (No Installation Required)
If you just need to quickly inspect files and don't want to install anything, FViewer can run entirely inside your web browser without a backend server. 

*(Note: In this mode, some advanced features like python integration and remote catalog queries, but the core viewing and plotting tools work perfectly.)*

To use the standalone version:

1. Navigate to the [Demo page](demo.md).
2. Load your `.fits` file directly into the browser window. 

Because all the heavy lifting (like image processing and coordinate math) is done securely inside your browser using WebAssembly, **your data never leaves your computer**.
