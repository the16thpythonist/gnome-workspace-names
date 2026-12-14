# Headless tests

```bash
make test        # or: tests/run-headless.sh
```

`run-headless.sh` starts a separate GNOME Shell with `--headless --virtual-monitor 1920x1080`
on its own D-Bus session, with its own settings database, data and runtime directories.
Nothing in your running session changes, and you don't need to log out.

The shell loads two extensions: Workspace Names itself (the repository, symlinked) and the
test driver in `driver/`. The driver uses virtual keyboard and pointer devices to:

- show names and the dimmed placeholder in the top bar
- check the name in the workspace-switch popup
- rename by click + <kbd>Enter</kbd>, by <kbd>Super</kbd>+<kbd>F2</kbd>, cancel with <kbd>Esc</kbd>,
  save by clicking elsewhere, clear a name
- check that no input grab is left behind
- check the overview headings and thumbnail labels, and renaming while in the overview
- disable and re-enable the extension cleanly

It prints one `PASS` or `FAIL` line per check, then quits the shell. The script also fails if
Clutter reports actors without an allocation (a stuck overview layout) or a JavaScript error.
Screenshots of the top bar, the switch popup, the rename field and the overview, plus the
full shell log, are written to `tests/out/`.

On Ubuntu the shell runs in the `ubuntu` session mode, so the Yaru theme and dock are used;
elsewhere it runs in the default `user` mode.

**Why the environment is set before `dbus-run-session`:** services that the private bus
starts on demand, such as dconf, inherit the environment of `dbus-run-session`. If
`XDG_CONFIG_HOME` were only changed inside the session, the test settings would end up in
your real settings database.
