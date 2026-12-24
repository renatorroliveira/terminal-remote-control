//! Finds the sequences with which a program erases the scrollback, `CSI 3 J` as `clear` sends it and `ESC c` as `reset`
//! does. libghostty-vt acts on them without saying so, and what a session saved to disk must go with it (US-3.2.3).

/// Scans output that may split a sequence across chunks. It reads no strings, such as an OSC's: an escape ends those, so
/// one inside them starts a sequence of its own for the terminal too.
#[derive(Debug, Default)]
pub(crate) struct EraseScanner {
    state: State,
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
enum State {
    #[default]
    Ground,
    Escape,
    Csi(Parameter),
}

/// What a control sequence's parameters say so far.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Parameter {
    None,
    Three,
    Other,
}

impl EraseScanner {
    /// Whether a sequence that erases the scrollback ends in `bytes`.
    pub(crate) fn scan(&mut self, bytes: &[u8]) -> bool {
        let mut found = false;
        for &byte in bytes {
            found |= self.step(byte);
        }
        found
    }

    fn step(&mut self, byte: u8) -> bool {
        let (next, erased) = match (self.state, byte) {
            (_, 0x1b) => (State::Escape, false),
            (State::Escape, b'[') => (State::Csi(Parameter::None), false),
            (State::Escape, b'c') => (State::Ground, true),
            (State::Csi(Parameter::None), b'3') => (State::Csi(Parameter::Three), false),
            (State::Csi(_), 0x20..=0x3f) => (State::Csi(Parameter::Other), false),
            (State::Csi(parameter), b'J') => (State::Ground, parameter == Parameter::Three),
            // Other control characters act within a sequence without ending it; CAN and SUB end it.
            (State::Csi(_), 0x00..=0x17 | 0x19 | 0x1c..=0x1f) => (self.state, false),
            _ => (State::Ground, false),
        };
        self.state = next;
        erased
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn finds(chunks: &[&[u8]]) -> bool {
        let mut scanner = EraseScanner::default();
        chunks.iter().filter(|chunk| scanner.scan(chunk)).count() > 0
    }

    #[test]
    fn finds_what_clear_and_reset_send_even_split_across_chunks() {
        assert!(finds(&[b"\x1b[H\x1b[2J\x1b[3J"]));
        assert!(finds(&[b"text\x1bc\x1b[!p"]));
        assert!(finds(&[b"text\x1b", b"[", b"3", b"Jmore"]));
        assert!(finds(&[b"\x1b]0;title\x1b[3J"]));
    }

    #[test]
    fn passes_over_sequences_that_leave_the_scrollback() {
        for output in [
            &b"\x1b[2J"[..],
            b"\x1b[J",
            b"\x1b[3K",
            b"\x1b[33J",
            b"\x1b[1;3J",
            b"\x1b[3\x18J",
            b"\x1b(c",
            b"[3J",
            b"3Jc",
        ] {
            assert!(!finds(&[output]), "{output:?}");
        }
    }
}
