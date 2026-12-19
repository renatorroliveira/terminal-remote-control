# TRC shell integration for PowerShell 7 and Windows PowerShell 5.1 (US-6.3,
# P-102). The holder starts PowerShell with -NoExit and this script as an
# encoded command, which no execution policy refuses, so it runs after the
# user's profile. It wraps the prompt to mark each prompt and the end of each
# command with OSC 133 and to report the working folder with OSC 7, and marks
# where each command starts: from PSReadLine's Enter once PSReadLine has
# loaded, or, without it (pwsh 7.5 and earlier leave it out while a screen
# reader runs, as Windows PowerShell 5.1 was seen to, and pwsh 7 may under
# the Restricted policy), as PowerShell
# looks up the line's commands, or, should something replace that hook, at
# the next prompt, which hooks the lookups again. With PSReadLine or without,
# it keeps each command's status from any other lookup handler. It changes no
# file, and marks never make TRC act (SEC-06).

if (-not $Global:__TrcHooked) {
    $Global:__TrcHooked = $true
    $Global:__TrcPrompted = $false
    $Global:__TrcBound = $false
    $Global:__TrcHistoryId = -1
    $Global:__TrcError = $null
    $Global:__TrcExit = $null
    $Global:__TrcStarted = $false
    $Global:__TrcInPrompt = $false
    $Global:__TrcLookup = $null
    $Global:__TrcInLookup = $false
    $Global:__TrcReadLine = $false
    $Global:__TrcSucceeded = $null
    $Global:__TrcPrompt = $function:prompt

    # Whether the failed command was a cmdlet: it left an error record of its
    # own, not one a program's exit code or error output makes. A cmdlet that
    # fails after a program did would otherwise report the program's code.
    # A command whose $LASTEXITCODE changed ran a program, whose code counts.
    function Global:__TrcCmdletFailed {
        if ($Global:Error.Count -eq 0) {
            return $false
        }
        $newest = $Global:Error[0]
        if ([object]::ReferenceEquals($newest, $Global:__TrcError)) {
            return $false
        }
        $id = [string]$newest.FullyQualifiedErrorId
        -not ($id -like 'NativeCommandError*' -or $id -like 'ProgramExitedWithNonZeroCode*')
    }

    function Global:__TrcUrl([string] $Path) {
        $builder = New-Object System.Text.StringBuilder
        foreach ($byte in [System.Text.Encoding]::UTF8.GetBytes($Path)) {
            if (($byte -ge 48 -and $byte -le 57) -or ($byte -ge 65 -and $byte -le 90) -or
                ($byte -ge 97 -and $byte -le 122) -or ('/._~:-'.IndexOf([char]$byte) -ge 0)) {
                [void]$builder.Append([char]$byte)
            } else {
                [void]$builder.Append('%' + $byte.ToString('X2'))
            }
        }
        $builder.ToString()
    }

    # Marks a command's start from PSReadLine's Enter, bound again whenever
    # PSReadLine is loaded anew, or without PSReadLine from the lookup hook.
    # With PSReadLine the hook marks nothing, and only wraps another handler.
    function Global:__TrcBindEnter {
        $readLine = Get-Module -Name PSReadLine
        $Global:__TrcReadLine = $null -ne $readLine
        if ($null -eq $readLine -or $null -ne $ExecutionContext.InvokeCommand.PreCommandLookupAction) {
            __TrcHookLookup
        }
        if ($null -eq $readLine) {
            return
        }
        if ([object]::ReferenceEquals($readLine, $Global:__TrcBound)) {
            return
        }
        $Global:__TrcBound = $readLine
        Set-PSReadLineKeyHandler -Chord Enter -ScriptBlock {
            [Microsoft.PowerShell.PSConsoleReadLine]::AcceptLine()
            $Global:__TrcStarted = $true
            [Console]::Write([string][char]27 + ']133;C' + [char]7)
        }
    }

    # Without PSReadLine, marks a command's start once per line as PowerShell
    # looks up the line's first command, or the Out-Default it adds to every
    # line, which it looks up for the host (CommandOrigin Runspace): scripts,
    # functions and tab completion look theirs up internally, and the host's
    # own lookups of prompt and TabExpansion2 do not count, nor any once
    # PSReadLine is back. It hands
    # every lookup on to the handler it found, which may set $? as it runs,
    # so it keeps $? for the prompt first. Otherwise it only tests conditions,
    # as a statement sets $? just before the prompt reads it, and it calls no
    # function, as each call would be a lookup of its own. A handler that
    # hands lookups on to the one before it reaches this hook again, which
    # then does nothing, so the lookup runs once through each.
    $Global:__TrcHook = [EventHandler[System.Management.Automation.CommandLookupEventArgs]] {
        param($name, $lookup)
        if ($Global:__TrcInLookup) {
            return
        }
        if ($null -ne $Global:__TrcLookup -and $name -eq 'prompt') {
            $Global:__TrcSucceeded = $?
        }
        if (-not $Global:__TrcStarted -and -not $Global:__TrcInPrompt -and -not $Global:__TrcReadLine -and
            [string]$lookup.CommandOrigin -eq 'Runspace' -and $name -ne 'prompt' -and $name -ne 'TabExpansion2') {
            $Global:__TrcStarted = $true
            [Console]::Write([string][char]27 + ']133;C' + [char]7)
        }
        if ($null -ne $Global:__TrcLookup) {
            $Global:__TrcInLookup = $true
            try {
                $Global:__TrcLookup.Invoke($name, $lookup)
            } finally {
                $Global:__TrcInLookup = $false
            }
        }
    }

    # Hooks PowerShell's command lookups, keeping any handler already there,
    # and hooks them again at each prompt once something replaced or cleared
    # the hook, as another handler's statements would set $? before the prompt
    # reads it. Under a screen reader PowerShell starts without PSReadLine, so
    # the hook is in place before the user can set a handler of their own. A
    # line that replaces the hook and then fails still ends with status 0, as
    # the hook comes back only at the next prompt.
    function Global:__TrcHookLookup {
        $current = $ExecutionContext.InvokeCommand.PreCommandLookupAction
        if ([object]::ReferenceEquals($current, $Global:__TrcHook)) {
            return
        }
        $Global:__TrcLookup = $current
        $ExecutionContext.InvokeCommand.PreCommandLookupAction = $Global:__TrcHook
    }

    function Global:prompt {
        $succeeded = $Global:?
        $exitCode = $Global:LASTEXITCODE
        if ($null -ne $Global:__TrcSucceeded) {
            $succeeded = $Global:__TrcSucceeded
            $Global:__TrcSucceeded = $null
        }
        $Global:__TrcInPrompt = $true
        $esc = [string][char]27
        $bel = [string][char]7
        $marks = ''
        $last = Get-History -Count 1
        $lastId = -1
        if ($null -ne $last) {
            $lastId = $last.Id
        }
        if ($Global:__TrcPrompted) {
            if ($lastId -ne $Global:__TrcHistoryId) {
                $status = 0
                if (-not $succeeded) {
                    $status = 1
                    $ran = -not [object]::Equals($exitCode, $Global:__TrcExit)
                    if (($exitCode -is [int]) -and ($exitCode -ne 0) -and ($ran -or -not (__TrcCmdletFailed))) {
                        $status = $exitCode
                    }
                }
                if (-not $Global:__TrcStarted) {
                    $marks += $esc + ']133;C' + $bel
                }
                $marks += $esc + ']133;D;' + $status + $bel
            } else {
                $marks += $esc + ']133;D' + $bel
            }
        }
        $Global:__TrcHistoryId = $lastId
        $location = $ExecutionContext.SessionState.Path.CurrentLocation
        if ($location.Provider.Name -eq 'FileSystem') {
            $path = $location.ProviderPath.Replace('\', '/')
            if ($path -match '^[A-Za-z]:') {
                $path = '/' + $path
            }
            $marks += $esc + ']7;file://' + [System.Net.Dns]::GetHostName() + (__TrcUrl $path) + $bel
        }
        $marks += $esc + ']133;A' + $bel
        __TrcBindEnter
        $Global:LASTEXITCODE = $exitCode
        if ($null -ne $Global:__TrcPrompt) {
            $text = [string](& $Global:__TrcPrompt)
        } else {
            $text = 'PS ' + $location + '> '
        }
        $Global:__TrcPrompted = $true
        $Global:__TrcExit = $Global:LASTEXITCODE
        $Global:__TrcStarted = $false
        $Global:__TrcInPrompt = $false
        if ($Global:Error.Count -gt 0) {
            $Global:__TrcError = $Global:Error[0]
        }
        $marks + $text + $esc + ']133;B' + $bel
    }
}
