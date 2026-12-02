/* =========================================================================
   Combinou — configuração
   -------------------------------------------------------------------------
   firebaseUrl: endereço do seu Firebase Realtime Database.
     - Vazio  → modo local: os dados ficam só no navegador (um celular só).
     - Preenchido → cada um usa o próprio celular e tudo sincroniza.
     Ex.: 'https://combinou-12345-default-rtdb.firebaseio.com'
   Se você publicar pelo GitHub Actions e criar a variável FIREBASE_URL no
   repositório, o workflow preenche este arquivo sozinho.
   ========================================================================= */
window.COMBINOU_CONFIG = {
  firebaseUrl: 'https://nosdois-f493e-default-rtdb.firebaseio.com/',
};
