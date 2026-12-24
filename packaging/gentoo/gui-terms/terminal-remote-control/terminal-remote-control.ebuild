# Copyright 2026 Renato Oliveira
# Distributed under the terms of the MIT License

EAPI=8

inherit chromium-2 desktop unpacker xdg

DESCRIPTION="Accessible terminal sessions that live on your hosts"
HOMEPAGE="https://github.com/renatorroliveira/terminal-remote-control"
SRC_URI="
	amd64? ( ${HOMEPAGE}/releases/download/v${PV}/${P}-linux-amd64.deb )
	arm64? ( ${HOMEPAGE}/releases/download/v${PV}/${P}-linux-arm64.deb )
"
S="${WORKDIR}"

# TRC itself, the licenses in resources/notices, and Chromium's own.
LICENSE="MIT Apache-2.0 BSD ISC LGPL-2.1+ MPL-2.0 OFL-1.1"
SLOT="0"
KEYWORDS="-* ~amd64 ~arm64"
RESTRICT="mirror strip"

# The blocker is this package's name before 0.10.0, which installs the same desktop entry.
RDEPEND="
	!app-misc/trc-desktop-bin
	>=app-accessibility/at-spi2-core-2.46.0:2
	app-misc/ca-certificates
	dev-libs/expat
	dev-libs/glib:2
	dev-libs/nspr
	dev-libs/nss
	media-libs/alsa-lib
	media-libs/mesa
	net-print/cups
	sys-apps/dbus
	sys-libs/glibc
	virtual/libudev
	virtual/openssh
	x11-libs/cairo
	x11-libs/gtk+:3
	x11-libs/libdrm
	x11-libs/libX11
	x11-libs/libxcb
	x11-libs/libXcomposite
	x11-libs/libXdamage
	x11-libs/libXext
	x11-libs/libXfixes
	x11-libs/libxkbcommon
	x11-libs/libXrandr
	x11-libs/libnotify
	x11-libs/pango
	x11-misc/xdg-utils
"

QA_PREBUILT="*"

src_configure() {
	default
	# The app never runs without Chromium's sandbox, which needs user namespaces here: nothing is set-user-ID.
	chromium_suid_sandbox_check_kernel_config
}

src_install() {
	local app="opt/Terminal Remote Control"
	insinto /opt/${PN}
	doins -r "${app}"/.
	fperms 0755 /opt/${PN}/{${PN}-desktop,chrome-sandbox,chrome_crashpad_handler}
	fperms 0755 /opt/${PN}/resources/bin/{askpass,known-hosts}
	dosym -r /opt/${PN}/${PN}-desktop /usr/bin/${PN}-desktop

	sed -e "s|^Exec=.*|Exec=/usr/bin/${PN}-desktop %U|" \
		usr/share/applications/dev.trc.desktop.desktop > "${T}"/dev.trc.desktop.desktop || die
	domenu "${T}"/dev.trc.desktop.desktop
	insinto /usr/share/icons
	doins -r usr/share/icons/hicolor

	# Portage compresses man pages itself.
	gunzip usr/share/man/man*/*.gz || die
	doman usr/share/man/man*/*
}
