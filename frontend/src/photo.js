export async function readPhoto(file) {
  if (!file?.size) return null;
  if (file.size > 2 * 1024 * 1024 || !['image/png', 'image/jpeg'].includes(file.type))
    throw Error('Choose a JPEG or PNG under 2 MiB');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error('Could not read the selected photo'));
    reader.readAsDataURL(file);
  });
}
