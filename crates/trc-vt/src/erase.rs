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
    /// In a control sequence, and whether a 3 was among its parameters.
    Csi {
        three: bool,
    },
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
            (State::Escape, b'[') => (State::Csi { three: false }, false),
            (State::Escape, b'c') => (State::Ground, true),
            (State::Csi { .. }, b'3') => (State::Csi { three: true }, false),
            // `03`, `3;` and `?3` count too. So does a 33, which erases nothing: the file is then written again, no more.
            (State::Csi { three }, b'J') => (State::Ground, three),
            // Other parameters and control characters do not end the sequence; CAN and SUB do.
            (State::Csi { .. }, 0x00..=0x17 | 0x19 | 0x1c..=0x3f) => (self.state, false),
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

    /// libghostty-vt takes these for the same.
    #[test]
    fn finds_the_other_ways_to_write_it() {
        for output in [&b"\x1b[?3J"[..], b"\x1b[03J", b"\x1b[3;J", b"\x1b[3;1J"] {
            assert!(finds(&[output]), "{output:?}");
        }
    }

    #[test]
    fn passes_over_sequences_that_leave_the_scrollback() {
        for output in [
            &b"\x1b[2J"[..],
            b"\x1b[J",
            b"\x1b[3K",
            b"\x1b[1;2J",
            b"\x1b[3\x18J",
            b"\x1b(c",
            b"[3J",
            b"3Jc",
        ] {
            assert!(!finds(&[output]), "{output:?}");
        }
    }
}
