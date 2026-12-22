# A Linux desktop without a screen, for what the owner's computer cannot show (E7, P-132): GNOME on Wayland, and Orca,
# whose debug log records what it would say. The repository and the toolchain are mounted, never copied.
FROM ubuntu@sha256:a8417def3fc37c2d8cf513fe69ef871d415a45a27847779fae461c5047710edd
RUN apt-get update -qq \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
        at-spi2-core dbus dbus-user-session dbus-x11 gnome-shell gsettings-desktop-schemas libglib2.0-bin \
        openssh-client orca speech-dispatcher speech-dispatcher-espeak-ng xclip xdotool xvfb openbox \
        xdg-desktop-portal xdg-desktop-portal-gtk \
        libasound2t64 libatk-bridge2.0-0t64 libgbm1 libgtk-3-0t64 libnss3 libxss1 fonts-dejavu-core procps \
    && rm -rf /var/lib/apt/lists/*
RUN useradd --create-home --uid 1000 tester 2>/dev/null || usermod --login tester --home /home/tester --move-home ubuntu
USER tester
WORKDIR /home/tester
