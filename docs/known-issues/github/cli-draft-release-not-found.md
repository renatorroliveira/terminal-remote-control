# `gh` says a draft release doesn't exist when it couldn't look

| Field               | Value                                                                                                                                                                |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | GitHub CLI                                                                                                                                                           |
| Affects             | GitHub CLI 2.96.0 and later                                                                                                                                          |
| Who is hurt         | Release scripts, which may then create a second draft                                                                                                                |
| Upstream            | [cli#15383](https://github.com/cli/cli/issues/15383), open, about published releases. Its fix, [#15384](https://github.com/cli/cli/pull/15384), doesn't cover drafts |
| Evidence            | Reasoned from the source, and covered by our test                                                                                                                    |
| Drop the workaround | Once a failed lookup of a draft says so                                                                                                                              |

## What goes wrong

`gh release view` looks in two places: one for published releases, one for drafts. For a draft the first always answers "not
found". If the second fails for another reason, such as a network error, `gh` still reports "release not found".

## Example

```sh
gh release view v1.2.3   # a draft, while GitHub's GraphQL service has a problem
# release not found
```

## Our workaround

The release script lists all releases and looks for the tag itself: `tools/release/publish.ts`. `publish.test.ts` guards it.

## References

- [Where the two answers are combined](https://github.com/cli/cli/blob/18686526c8ca92e83c2bbc20cfe17987b2b98fb5/pkg/cmd/release/shared/fetch.go#L183)
