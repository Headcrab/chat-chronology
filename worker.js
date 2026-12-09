'use strict';

let stylesheet;
let database;

function readStylesheet() {
  stylesheet ??= fetch(chrome.runtime.getURL('view.css')).then(response => {
    if (!response.ok) throw new Error('Не удалось загрузить оформление.');
    return response.text();
  }).catch(error => {
    stylesheet = null;
    throw error;
  });
  return stylesheet;
}

function openDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('chat-chronology-cache', 2);
    request.onupgradeneeded = event => {
      if (event.oldVersion < 1) request.result.createObjectStore('snapshots');
      if (event.oldVersion < 2) request.result.createObjectStore('settings');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        database = null;
      };
      resolve(request.result);
    };
  }).catch(error => {
    database = null;
    throw error;
  });
  return database;
}

async function accessStore(name, key, snapshot, migrate = false) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const operation = db.transaction(name, snapshot || migrate ? 'readwrite' : 'readonly');
    const store = operation.objectStore(name);
    const previous = store.get(key);
    let value;
    operation.onabort = () => reject(operation.error ?? new Error('Кэш истории недоступен.'));
    operation.oncomplete = () => resolve(value ?? null);
    previous.onsuccess = () => {
      if (snapshot) {
        if (name !== 'snapshots' || !previous.result || previous.result.startedAt <= snapshot.startedAt) {
          store.put(snapshot, key);
        }
      } else {
        value = previous.result;
        if (migrate && !value) {
          const legacy = store.get('appearance');
          legacy.onsuccess = () => {
            if (!legacy.result) return;
            value = legacy.result;
            store.put(value, key);
            store.delete('appearance');
          };
        }
      }
    };
  });
}

async function accessAccountStore(name, key, snapshot) {
  if (typeof key !== 'string' || !/^[0-9a-f]{64}$/.test(key)) {
    throw new Error('Некорректный ключ аккаунта.');
  }
  return accessStore(name, key, snapshot, name === 'settings' && !snapshot);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || sender.origin !== 'https://chatgpt.com' || sender.frameId !== 0) return false;
  let result;
  switch (message?.kind) {
    case 'chronology:style':
      result = readStylesheet();
      break;
    case 'chronology:cache-read':
      result = accessAccountStore('snapshots', message.key);
      break;
    case 'chronology:cache-write':
      result = accessAccountStore('snapshots', message.key, message.snapshot);
      break;
    case 'chronology:settings-read':
      result = accessAccountStore('settings', message.key);
      break;
    case 'chronology:settings-write':
      result = accessAccountStore('settings', message.key, message.settings);
      break;
    default:
      return false;
  }
  result.then(
    value => sendResponse({ value }),
    error => sendResponse({ error: error.message })
  );
  return true;
});
