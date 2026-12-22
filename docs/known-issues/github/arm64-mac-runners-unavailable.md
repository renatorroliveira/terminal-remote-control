# Jobs on arm64 Macs are cancelled because no runner is free

| Field               | Value                                                                                                                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fix belongs in      | GitHub Actions                                                                                                                                                         |
| Affects             | Jobs with `macos-15` and other arm64 images, since November 2026                                                                                                       |
| Who is hurt         | Projects that build or test for Apple silicon, this one included                                                                                                       |
| Upstream            | [runner-images#15291](https://github.com/actions/runner-images/issues/15291), open. GitHub expects public projects to be back to normal "over Jan-Feb" 2027, "roughly" |
| Evidence            | Our own runs on 2026-12-21 and 22                                                                                                                                      |
| Drop the workaround | Once jobs start reliably again                                                                                                                                         |

## What goes wrong

A job waits 15 minutes for a runner and is then cancelled with "The job was not acquired by Runner of type hosted even after
multiple attempts". The run counts as failed and the badge turns red, although no test failed. On 2026-12-22 about a third of our
requests for `macos-15` got a runner, and fewer during the working day. Intel Macs were quick to get.

## Example

```sh
gh run view <run> --json jobs --jq '.jobs[] | select(.conclusion == "cancelled") | .name'
```

The job's annotation has the reason.

## Our workaround

Rerun only what failed: `gh run rerun <run> --failed`. GitHub says that "re-running doesn't reliably help"; it worked for
us after several tries. It keeps every finished job, and in a release also the release commit. Call a run good only when `gh run view <run> --json conclusion` says `success`.

## References

- [GitHub's answer](https://github.com/actions/runner-images/issues/15291#issuecomment-7035028373): "This is a capacity issue"
- [The outlook](https://github.com/orgs/community/discussions/211885)
