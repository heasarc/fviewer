# 0.5.2
  - Fix styling bug for the y-axis the plotter.
  - Fix the mismatch between plot and general color theme when switching.
  - Add toggle buttons for HDU explorer and plots under View in addition to their icons in the workspace.
  - The table viewer now supports scrolling and jumping to rows beyond browser scroll limits.
# 0.5.1
  - Fix the color contrast in the server browser in light mode.
  - Ensure the docs are updated for the plotting changes in 0.5.0
# 0.5.0
  - Expand plotting with line plots, multi-series overlays, 2D heatmaps, and CDF/CCDF plots.
  - Add DS9-inspired color maps and a responsive image colorbar with manual contrast/bias controls and reset.
  - Add row numbers as selectable axes/series in scatter, line, and 2D heatmap plots.

# 0.4.5
  - Add light/dark theme support.
  - Add colormap inversion.
  - Move version info from About menu to File menu.
  - Disable Reset View when no image is displayed.
  - Fix hidden overflow in the plotting panel.
  - Security updates to frontend dependencies.
# 0.4.4
  - Add --version (-v) to the command line interface.
  - Enhancements:
    - Document how to use fviewer in a remote machine.
# 0.4.3
  - Add support for opening files from the command line that are outside the working space.
# 0.4.1
  - Add support for loading astropy HDUList from python, in addition to a file path.
  - Enhancements:
    - Security updates to the python lock file
    - Add github action for tests.
  - Bug fixes:
    - Update wasm-cfitsio to 0.0.11 to fix a bug in reading WCS keywords. 

# 0.4.0
  - Allow reading fits files based on content rather than file extension.
  - Enhancements:
    - Add checksum verification.
    - Add support for BITPIX=64, TLOGICAL in tables.
    - Expose alternative WCS in the header.
    - Replace alert() with feedback messages in the app.
    - UX/UI imporvements:
      - Add some guidance to the starting screen to use up the empty space.
      - Add an option for side-by-side view when both image and table are visible.
      - Region mode shows up in the drop down button when viewing an image.
      - Catalog menu visible all the time but disabled with when not connected.
      - Make the column selector a dropdown rather than a long list of checkboxes.
      - Make the plotter into overlay for small screens
    - Add useful agent skills.
    - Use public releases of votable-wasm and wasm-cfitsio instead of hardcoded local ones.
  - Bug fixes:
    - Fix HIERARCH and CONTINUE keyword parsing
    - Add a delay between closing the browser and the server shutdow to allow for things like browser referesh etc.
    - Fix 'Reset View' button that was not working correctly.

# 0.3.8
  - Enhancements:
   - Increment port if 8000 is in use instead of failing.
   - The command line process now stops when the browser or tab are closed.
  - Bug fixes:
    - Fix how compressed images were read.

# 0.3.7
  - Skip due to pypi issue.

# 0.3.6
 - Add docs and gh publishing.
 - Enhancements:
   - Header menu is now View/Edit instead of just Edit.
 - Bug fixes:
   - HDU images with 0 width or height.

# 0.3.5
- Improvements on testing infrastrucutre and coverage:
  - Internal refactoring of fits and vo workers to enable testing.
- Bug fixes:
  - Fix the url for tap-proxy when running inside jupyterlab
  - Fix UI borders for tables
  - Fix region calculations math.

# 0.3.4
- Add support for log scale plotting.
- Bug fixes:
  - Fits Tables display should use full height.
  - Fits tables should not be closable.
  - Fix: Loading a new file after an image+votable setup was not working.

# 0.3.3
- Add support for querying catalogs and displaying their results on an image.

# 0.3.2
- Add support for reading and displaying multidimentional images.
- Add support for automatically detecting API url inside jupyterlab.

# 0.3.1
- Add support for vector columns.

# 0.3.0
- Introduce the plugin system and move some parts to it.
- Bug fixes:
  - Table viewer does not update when opening a new file
  - Tables with a small number of rows don't immediately show content.

# 0.2.6
- add more docs
- Add support for physical units in region files

# 0.2.5
- add security checks and tests.
- Add support for saving and loading region files from the server.

# 0.2.4
- add support for ds9 region format (wcs, background).

# 0.2.3
- Add option to pass a file name to open in the CLI
- Fix API call urls

# 0.2.2
- Add performance enhancements for large tables.
- Add table column resize in the UI.
- Add licensing.

# 0.2
- Add server option for python interaction
- Add packaging for pip

# 0.1
- Browser-only MVP version
