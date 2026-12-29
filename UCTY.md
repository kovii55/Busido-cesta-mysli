# Jak zapnout účty (jednou, zdarma, bez karty)

1. Otevři https://console.firebase.google.com, přihlas se svým Googlem a dej **Vytvořit projekt**. Název třeba `busido`. Google Analytics nezapínej.
2. **Authentication → Začít → Metoda přihlášení**: zapni **E-mail/heslo** a u něj i **Odkaz v e-mailu**. Pokud chceš tlačítko Google, zapni i **Google**.
3. **Authentication → Nastavení → Autorizované domény**: přidej `kovii55.github.io`.
4. **Firestore Database → Vytvořit databázi**: umístění v Evropě (`eur3` nebo `europe-west`), produkční režim. Na kartě **Pravidla** smaž, co tam je, vlož obsah souboru `firestore.rules` a dej **Publikovat**.
5. **Nastavení projektu (ozubené kolo) → Vaše aplikace → `</>` (Web)**: pojmenuj ji a zkopíruj blok `firebaseConfig`. Ten patří do `src/firebase.js`.

**Když se změní soubor `firestore.rules`** (naposledy ve verzi 3.3 kvůli přátelům), je potřeba jeho nový obsah znovu vložit do Firestore Database → Pravidla a dát **Publikovat**. Samo se to nepřenese.

Údaj `apiKey` v tom bloku není tajný klíč, jen říká, ke kterému projektu hra patří, a uvidí ho každý, kdo hru otevře. Postup hráčů chrání přihlášení a pravidla. Klíče k AI jsou něco jiného a do kódu nikdy nepatří.

## Meze bezplatného tarifu
- přihlášení odkazem v e-mailu: 5 e-mailů denně pro celou hru (heslo žádný takový strop nemá), 1000 potvrzovacích e-mailů a 150 obnov hesla denně
- ukládání: 20 000 zápisů denně, tedy zhruba tisíce bitev
- dvoufázové ověření kódem z aplikace: projekt se musí zdarma povýšit na „Identity Platform“ (strop 3 000 hráčů denně) a ověřování kódem se musí zapnout zvlášť
