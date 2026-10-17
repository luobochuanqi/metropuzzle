import { createId } from './identity.js';
const DB_NAME = 'metropuzzle-private-v1';
let database;
function db() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      for (const name of ['photos', 'queue']) request.result.createObjectStore(name, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { database = null; reject(new Error('当前浏览器不能保存离线内容')); };
  });
  return database;
}
async function transact(name, mode, operation) {
  const database = await db();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(name, mode);
    const request = operation(transaction.objectStore(name));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = () => reject(new Error('离线保存失败，请检查浏览器存储空间'));
  });
}
export const listQueue = async () => (await transact('queue', 'readonly', (store) => store.getAll())).sort((a,b) => a.createdAt - b.createdAt);
export const enqueue = (entry) => transact('queue', 'readwrite', (store) => store.put({ ...entry, id: entry.body.opId, createdAt: Date.now() }));
export const removeQueued = (id) => transact('queue', 'readwrite', (store) => store.delete(id));
export const listPhotos = async (sessionId) => (await transact('photos', 'readonly', (store) => store.getAll())).filter((photo) => !sessionId || photo.sessionId === sessionId);
export const deletePhoto = (id) => transact('photos', 'readwrite', (store) => store.delete(id));

// 重绘后保存，清除原文件中的 EXIF 与坐标；照片不会上传到服务器。
export async function savePhoto(file, { sessionId, nodeId, caption = '' }) {
  if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('请选择 JPG、PNG 或 WebP 照片');
  if (file.size > 20 * 1024 * 1024) throw new Error('照片超过 20 MB，请选择小一点的图片');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob) throw new Error('无法处理这张照片，请换一张重试');
    const photo = { id: createId(), sessionId, nodeId, caption: caption.slice(0, 120), createdAt: new Date().toISOString(), blob, verification: 'self_reported', coordinates: null };
    await transact('photos', 'readwrite', (store) => store.put(photo));
    return photo;
  } finally { bitmap.close(); }
}
