# Terminal Remote Control for Gentoo

The Portage overlay of [Terminal Remote Control](https://github.com/renatorroliveira/terminal-remote-control), an
accessible desktop terminal manager. It installs the released app for amd64 and arm64. `eselect repository` comes with
`app-eselect/eselect-repository`, and syncing needs `dev-vcs/git`.

```sh
sudo eselect repository add terminal-remote-control-overlay git https://github.com/renatorroliveira/terminal-remote-control-overlay.git
sudo emaint sync -r terminal-remote-control-overlay
echo 'gui-terms/terminal-remote-control' | sudo tee /etc/portage/package.accept_keywords/terminal-remote-control
sudo emerge --ask gui-terms/terminal-remote-control
```

Start it from the app menu or with `terminal-remote-control-desktop`. New versions then come with `emerge --sync` and
your usual update of `@world`; the overlay keeps the newest two.

Each release writes this repository from
[`packaging/gentoo`](https://github.com/renatorroliveira/terminal-remote-control/tree/main/packaging/gentoo), and
overwrites changes made here. Report problems in the
[main repository's issues](https://github.com/renatorroliveira/terminal-remote-control/issues).
