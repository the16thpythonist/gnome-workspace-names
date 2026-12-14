# Workspace Names

A GNOME Shell extension that lets you name your workspaces and rename them on the spot.
The name of the current workspace sits next to the workspace dots in the top bar, under
the dots when you switch workspaces, and on the workspaces in the overview.

![Top bar: the workspace name next to the dots, and the same name being edited](docs/top-bar.png)

## What it does

- **Top bar.** The current workspace's name appears right after the workspace dots.
  A workspace without a name shows a dimmed "Workspace 3".
- **Rename in place.** Click the name, or press <kbd>Super</kbd>+<kbd>F2</kbd> from anywhere,
  and it turns into a text field. <kbd>Enter</kbd> saves, <kbd>Esc</kbd> cancels, and clicking
  anywhere else saves. Clear the text to remove a name.
- **Switch popup.** When you change workspace with the keyboard
  (<kbd>Ctrl</kbd>+<kbd>Alt</kbd>+arrow, <kbd>Super</kbd>+<kbd>Page Up/Down</kbd>), the name of the
  workspace you land on is shown under the dots.
- **Overview.** Each workspace shows its name at the top of its preview, and named
  workspaces get a small label on their thumbnail.

| Switching workspaces | Overview |
| --- | --- |
| ![Switch popup with the name under the dots](docs/switch-popup.png) | ![Overview with names on the workspace and thumbnails](docs/overview.png) |

Names belong to the workspace's position (first, second, …). They are stored in GNOME's own
`org.gnome.desktop.wm.preferences workspace-names` setting, so they survive restarts and
you can also set them from a terminal:

```bash
gsettings set org.gnome.desktop.wm.preferences workspace-names "['Thesis', 'Experiments', 'Mail']"
```

## Requirements

GNOME Shell 50. It is written against the current shell and has only been tested there;
older versions are not declared as supported.

## Install

```bash
git clone https://github.com/the16thpythonist/gnome-workspace-names.git
cd gnome-workspace-names
make install
```

GNOME Shell looks for new extensions when you log in, so log out and back in once, then
enable it:

```bash
gnome-extensions enable workspace-names@the16thpythonist.github.io
```

To remove it, run `make uninstall`.

### Changing the shortcut

The rename shortcut is a normal GSettings key:

```bash
gsettings --schemadir ~/.local/share/gnome-shell/extensions/workspace-names@the16thpythonist.github.io/schemas \
    set org.gnome.shell.extensions.workspace-names rename-workspace "['<Super>n']"
```

## Development

| Command | What it does |
| --- | --- |
| `make install` | Compile the settings schema and copy the extension into `~/.local/share/gnome-shell/extensions/` |
| `make test` | Run the extension in a throwaway headless GNOME Shell and check it; see [tests/README.md](tests/README.md) |
| `make pack` | Build the zip for extensions.gnome.org |

## License

GPL-2.0-or-later, see [LICENSE](LICENSE).
