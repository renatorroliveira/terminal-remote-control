# TRC shell integration for PowerShell 7 and Windows PowerShell 5.1 (US-6.3,
# P-102). The holder starts PowerShell with -NoExit and this script as an
# encoded command, which no execution policy refuses, so it runs after the
# user's profile. It wraps the prompt to mark each prompt and the end of each
# command with OSC 133 and to report the working folder with OSC 7, and binds
# PSReadLine's Enter, once PSReadLine has loaded, to mark where each command
# starts. It changes no file, and marks never make TRC act (SEC-06).

if (-not $Global:__TrcHooked) {
    $Global:__TrcHooked = $true
    $Global:__TrcPrompted = $false
    $Global:__TrcBound = $false
    $Global:__TrcHistoryId = -1
    $Global:__TrcError = $null
    $Global:__TrcExit = $null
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

    function Global:__TrcBindEnter {
        if ($Global:__TrcBound -or -not (Get-Module -Name PSReadLine)) {
            return
        }
        $Global:__TrcBound = $true
        Set-PSReadLineKeyHandler -Chord Enter -ScriptBlock {
            [Microsoft.PowerShell.PSConsoleReadLine]::AcceptLine()
            [Console]::Write([string][char]27 + ']133;C' + [char]7)
        }
    }

    function Global:prompt {
        $succeeded = $Global:?
        $exitCode = $Global:LASTEXITCODE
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
        if ($Global:Error.Count -gt 0) {
            $Global:__TrcError = $Global:Error[0]
        }
        $marks + $text + $esc + ']133;B' + $bel
    }
}
