/**
 * The bundled Windows `trcd.exe` of `arch` under the app's resources folder, which runs the app's SSH helpers, makes
 * its folders user-only (D-66, D-68) and installs This computer's daemon on Windows (US-6.2).
 */
export function windowsTrcd(resources: string, arch: string): string {
    return `${resources}\\daemon\\${arch === 'arm64' ? 'windows-arm64' : 'windows-x64'}\\trcd.exe`;
}
