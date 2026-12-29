// Nettoyage des données que Decap CMS garde dans le navigateur.
// Ne touche ni au dépôt GitHub ni à la session (clé « decap-cms-user »).
(function () {
  const CLE_SESSION = 'decap-cms-user';
  const BASE = 'localforage';
  const TABLE = 'keyvaluepairs';

  // Un brouillon non enregistré est stocké sous « backup » ou « backup.<collection>… ».
  const estBrouillon = (cle) => cle === 'backup' || String(cle).startsWith('backup.');

  const attendre = (requete) =>
    new Promise((resolve, reject) => {
      requete.onsuccess = () => resolve(requete.result);
      requete.onerror = () => reject(requete.error);
    });

  // Ouvre la base de Decap sans la créer si elle n'existe pas encore.
  function ouvrirBase() {
    return new Promise((resolve, reject) => {
      const requete = indexedDB.open(BASE);
      let absente = false;
      requete.onupgradeneeded = () => {
        absente = true;
        requete.transaction.abort();
      };
      requete.onsuccess = () => resolve(requete.result);
      requete.onerror = () => (absente ? resolve(null) : reject(requete.error));
    });
  }

  async function avecTable(mode, action) {
    const base = await ouvrirBase();
    if (!base) return [];
    try {
      if (!base.objectStoreNames.contains(TABLE)) return [];
      const transaction = base.transaction(TABLE, mode);
      const fin = new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onabort = transaction.onerror = () => reject(transaction.error);
      });
      const resultat = await action(transaction.objectStore(TABLE));
      await fin;
      return resultat;
    } finally {
      base.close();
    }
  }

  const listerBrouillons = () =>
    avecTable('readonly', async (table) => (await attendre(table.getAllKeys())).filter(estBrouillon));

  async function vider(supprimerBrouillons) {
    await avecTable('readwrite', async (table) => {
      const cles = await attendre(table.getAllKeys());
      cles.filter((cle) => supprimerBrouillons || !estBrouillon(cle)).forEach((cle) => table.delete(cle));
      return [];
    });
    Object.keys(localStorage)
      .filter((cle) => cle !== CLE_SESSION)
      .forEach((cle) => localStorage.removeItem(cle));
    if (window.caches) {
      await Promise.all((await caches.keys()).map((nom) => caches.delete(nom)));
    }
  }

  async function nettoyer() {
    try {
      const brouillons = await listerBrouillons();
      if (!confirm("Vider le cache de l'administration ?\n\nLe site et votre connexion GitHub ne sont pas touchés. Enregistrez d'abord l'article en cours de modification.")) return;
      const supprimer =
        brouillons.length > 0 &&
        confirm(
          brouillons.length +
            ' brouillon(s) non enregistré(s) dans ce navigateur.\n\nOK : les supprimer définitivement.\nAnnuler : les conserver et vider seulement le reste.'
        );
      await vider(supprimer);
      alert('Cache vidé.');
      location.href = '/admin/index.html';
    } catch (erreur) {
      console.error(erreur);
      alert('Le cache n’a pas pu être vidé : ' + (erreur && erreur.message ? erreur.message : erreur));
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    let bouton = document.getElementById('vider-cache');
    if (!bouton) {
      bouton = document.createElement('button');
      bouton.id = 'vider-cache';
      bouton.type = 'button';
      bouton.textContent = '🧹 Vider le cache';
      bouton.style.cssText =
        'position:fixed;left:16px;bottom:16px;z-index:900;padding:8px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#334155;font:600 13px system-ui,sans-serif;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.15)';
      document.body.appendChild(bouton);
    }
    bouton.addEventListener('click', nettoyer);
  });
})();
