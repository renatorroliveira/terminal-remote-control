# A static library isn't used if a dynamic one lies beside it (macOS)

| Field               | Value                                                                           |
| ------------------- | ------------------------------------------------------------------------------- |
| Fix belongs in      | Rust's compiler; Apple's linker works as documented                             |
| Affects             | macOS                                                                           |
| Who is hurt         | Projects that link a C library statically                                       |
| Upstream            | [rust#124462](https://github.com/rust-lang/rust/issues/124462), open since 2024 |
| Evidence            | Seen in our build                                                               |
| Drop the workaround | Once Rust passes the archive's full path to the linker                          |

## What goes wrong

`cargo:rustc-link-lib=static=name` asks for `libname.a`. Apple's linker has no way to prefer an archive and takes
`libname.dylib` from the same folder. The program then builds, and fails to start on a computer without that library.

## Example

Put `libfoo.a` and `libfoo.dylib` in one folder and link with `static=foo`. `otool -L` on the result lists the dylib. We saw this in our own program; this short example hasn't been run by itself.

## Our workaround

The build script copies the archive to a folder of its own and links from there: `crates/ghostty-vt-sys/build.rs` (S1). The
Rust issue recommends the same.

## References

- [The order Apple's linker searches in](https://github.com/apple-oss-distributions/ld64/blob/d107295cbd91171e8ee2a6a604fda078ca4ea24b/doc/man/man1/ld-classic.1#L171)
