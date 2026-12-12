// Android: download the release APK into the cache and hand it to the system installer. Opening the APK link in
// the browser only leaves a "Download complete" notice that doesn't install anything.
import { File, Paths } from 'expo-file-system';
import { startActivityAsync } from 'expo-intent-launcher';

const FLAG_GRANT_READ_URI_PERMISSION = 1;

export async function downloadAndInstall(url: string, version: string, onProgress: (fraction: number) => void) {
  const apk = new File(Paths.cache, `JpWriting-${version}.apk`);
  await File.downloadFileAsync(url, apk, {
    idempotent: true,
    onProgress: ({ bytesWritten, totalBytes }) => totalBytes > 0 && onProgress(bytesWritten / totalBytes),
  });
  // The first time, Android asks to allow installs from JpWriting (Settings › Install unknown apps).
  await startActivityAsync('android.intent.action.VIEW', {
    data: apk.contentUri,
    type: 'application/vnd.android.package-archive',
    flags: FLAG_GRANT_READ_URI_PERMISSION,
  });
}
