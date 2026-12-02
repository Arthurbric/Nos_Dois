# 💞 Combinou

App web para um casal decidir coisas juntos no estilo **swipe**: arrastar para a direita = gostei, para a esquerda = passo. O app mostra **só o que os dois curtiram** (match), cada um ordena os matches e aparece a favorita com a compatibilidade.

Feito só com HTML, CSS e JavaScript, sem etapa de build. Funciona de dois jeitos:

- **Sincronizado (recomendado):** cada um usa o **próprio celular** e tudo aparece nos dois ao vivo. Os dados ficam num Firebase gratuito.
- **Local:** um celular só, passando de mão em mão. Os dados ficam no navegador.

---

## Usuários e PINs

Já vêm prontos, sem tela de configuração:

| Quem | PIN |
|---|---|
| **Arash** | `8585` |
| **Vitória ❤️** | `1001` |
| **Outros** (admin) | `9090` |

Dá para trocar nomes e PINs em **Outros → Admin → Pessoas e PINs**. ⚠️ No plano grátis do GitHub, o repositório do site é público, então qualquer pessoa consegue ver esses PINs padrão no código. Os dados de vocês continuam protegidos pelo código do casal (veja abaixo), mas o ideal é trocar os PINs logo depois de publicar. Os PINs novos ficam salvos no espaço de vocês, não no código.

Depois de **5 PINs errados**, o teclado bloqueia por 30 segundos.

---

## Como usar

1. Abra o app e **toque numa categoria**: Comida, Saída, Jogo, Surpresa (date em casa) ou Picante (+18).
2. Aparece **"Quem é você?"**: Arash, Vitória ❤️ ou **Outros**. Escolha e digite o PIN. "Outros" pede o PIN do admin e abre a página de admin. O app lembra quem você é até fechar. O seu avatar no canto de cima tem as opções **Trocar de pessoa** e **Sair**.
3. **Preparar:** cada um adiciona opções suas, se quiser (elas entram com certeza nos cartões), e escolhe quantos cartões quer ver. O total é a média dos dois, arredondada para cima: (20 + 15) ÷ 2 = 17,5 → **18**.
4. **Swipe:** os dois respondem os **mesmos cartões**, cada um no seu celular, ao mesmo tempo. Dá para arrastar ou usar ✕ / ♥ (no computador, as setas ← →). O ↺ desfaz o último cartão.
5. **Match:** são as opções em que os dois deram gostei. A tela atualiza sozinha quando o outro termina.
   - Sem nenhum match, o app **libera mais cartões sozinho** (lotes de 10, ajustável no admin).
   - **"Quero mais opções"** libera mais cartões mesmo quando já tem match.
6. **Ordenar:** cada um põe os matches em ordem (1 = o que mais quer), arrastando pelo ⠿ ou pelas setas.
7. **Resultado:** aparecem a favorita dos dois, o ranking, a compatibilidade de cada opção e a sintonia geral. Se der empate, tem 🪙 cara ou coroa.
8. **🔁 Jogar de novo** oferece duas opções:
   - **💾 Salvar e nova rodada:** os matches ficam salvos no **histórico** (com data e hora). A próxima rodada **só mostra opções que vocês ainda não viram** e pergunta de novo quantos cartões cada um quer. O máximo é calculado sozinho: com 100 opções, se a 1ª rodada usou 40, a 2ª deixa escolher no máximo **60**. Não dá para passar disso nem pelo botão ＋ nem pela barra. Também dá para adicionar opções novas antes da rodada.
   - **↺ Refazer do zero:** apaga as escolhas e libera todas as opções de novo. O histórico continua.

As rodadas salvas aparecem em **📅 Rodadas salvas**, no fim da tela de cada categoria. Toque numa delas para ver os matches daquele dia.

**Num celular só?** Dentro da categoria tem o link **"Num celular só? Trocar para…"**, que pede o PIN do outro.

**Picante (+18):** são 147 opções em três níveis de intensidade. Antes de abrir, vocês confirmam que têm 18 anos ou mais e que concordam em jogar. A confirmação é pedida de novo cada vez que voltam ao início. Só aparece o que os dois curtiram. Uma sugestão adicionada por um aparece como "de vocês", sem dizer quem sugeriu.

---

## Publicar no GitHub (GitHub Pages + GitHub Actions)

O GitHub **hospeda o site**. O workflow em `.github/workflows/deploy.yml` publica sozinho a cada alteração.

1. Crie um repositório no GitHub (ex.: `combinou`). No plano grátis, ele precisa ser **público** para usar o Pages.
2. Envie **o conteúdo da pasta `combinou`** para a raiz do repositório (`index.html` na raiz).
   - Pelo site do GitHub: **Add file → Upload files**. ⚠️ Pastas que começam com ponto (`.github`) costumam ficar ocultas no computador e podem não ir junto. Se isso acontecer, veja o passo 3b.
   - Pelo terminal:

     ```bash
     git init && git add . && git commit -m "Combinou" && git branch -M main
     ```

     ```bash
     git remote add origin https://github.com/SEU-USUARIO/combinou.git && git push -u origin main
     ```
3. No repositório: **Settings → Pages → Build and deployment → Source: "GitHub Actions"**.
   - a) Se a pasta `.github` foi enviada, o workflow **"Publicar no GitHub Pages"** já roda sozinho.
   - b) Se não foi, clique em **"Static HTML" → Configure → Commit changes**. Ele publica a pasta do jeito que está.
4. Em 1 ou 2 minutos, o endereço aparece em **Settings → Pages** (algo como `https://seu-usuario.github.io/combinou/`). Abra no celular e use **Compartilhar → Adicionar à Tela de Início** (iPhone) ou **⋮ → Adicionar à tela inicial** (Android). Ele abre em tela cheia, como um app, e funciona até sem internet no modo local.

> O GitHub Actions só **publica** o site. Ele não fica rodando um servidor nem guarda dados. Para os dois celulares verem a mesma partida, é preciso o Firebase (próxima seção). Sem ele, cada celular tem os próprios dados.

---

## Sincronizar os dois celulares (Firebase, grátis, uns 5 minutos)

1. Entre em <https://console.firebase.google.com> → **Criar projeto** (pode desligar o Google Analytics).
2. No menu: **Criação → Realtime Database → Criar banco de dados**. Escolha um local (ex.: Estados Unidos) e comece no **modo bloqueado**.
3. Na aba **Regras**, apague tudo, cole o conteúdo do arquivo `database.rules.json` (que está nesta pasta) e clique em **Publicar**:

   ```json
   {
     "rules": {
       ".read": false,
       ".write": false,
       "casais": {
         "$codigo": {
           ".read": "$codigo.length >= 20",
           ".write": "$codigo.length >= 20"
         }
       }
     }
   }
   ```
4. Na aba **Dados**, copie o endereço que aparece no topo (ex.: `https://combinou-12345-default-rtdb.firebaseio.com`).
5. Coloque o endereço no app, de um destes jeitos:
   - **Com o workflow:** no GitHub, **Settings → Secrets and variables → Actions → aba Variables → New repository variable**, com nome `FIREBASE_URL` e o endereço como valor. Depois, em **Actions**, rode o workflow de novo (**Run workflow**).
   - **Sem o workflow:** edite `js/config.js` no GitHub e preencha `firebaseUrl: '…'`.
6. **No celular do Arash:** abra o site → **Criar espaço do casal** → **Compartilhar** e mande o link para a Vitória (pelo WhatsApp, por exemplo).
7. **No celular da Vitória:** abra o link **uma vez**. Pronto: os dois ficam conectados (o código fica salvo em cada celular).

**Como fica protegido:** os dados ficam em `/casais/<código>`, e o código tem 26 caracteres aleatórios que **não estão no código do site**. As regras não deixam listar os espaços nem acessar sem o código. Ou seja, quem tem o link entra: mandem só pelo chat particular de vocês. Para reconectar um celular, vá em **Admin → Dados → Enviar link** ou **Ver código**.

O plano grátis (Spark) do Firebase sobra para isso: 1 GB guardado e 10 GB de transferência por mês.

---

## Rodar no computador (para testar)

```bash
python3 -m http.server 8000
```

Depois abra `http://localhost:8000`. Para testar no celular pela rede de casa, use `http://IP-DO-COMPUTADOR:8000`. O `index.html` também abre com dois cliques (no modo local).

---

## Bibliotecas

Todas estão em `js/vendor/`, então o app funciona sem CDN.

| Biblioteca | Para quê |
|---|---|
| **GSAP 3.13** | Cartões seguindo o dedo, voo, efeito elástico, transições, anel de compatibilidade |
| **SortableJS 1.15** | Arrastar para ordenar os matches (com setas ▲▼ como alternativa) |
| **canvas-confetti 1.9** | Comemoração (discreta e dourada no Picante) |
| **Firebase JS SDK 13 (compat)** | Sincronização em tempo real por WebSocket, com reconexão e fila offline. Só é carregado se o Firebase estiver configurado. |
| **Google Fonts** | Fraunces, Plus Jakarta Sans e Cormorant Garamond (sem internet, usa as fontes do sistema) |

Extras: **service worker** (`sw.js`) para abrir rápido e funcionar offline, e **manifest** para instalar na tela inicial.

---

## Estrutura

```
combinou/
├── index.html
├── manifest.webmanifest     # instalar na tela inicial
├── sw.js                    # cache offline (PWA)
├── database.rules.json      # regras do Firebase (copiar e colar no console)
├── .github/workflows/deploy.yml   # publica no GitHub Pages
├── css/style.css
├── js/
│   ├── config.js            # ⭐ endereço do Firebase (vazio = modo local)
│   ├── data.js              # ⭐ listas de opções
│   ├── storage.js           # ⭐ armazenamento: adaptador local e Firebase
│   ├── logic.js             # regras: média, sorteio com semente, lotes, match, pontuação
│   ├── ui.js                # toast, modal, teclado de PIN (com bloqueio), efeitos
│   ├── swipe.js             # pilha de cartões com gesto
│   ├── app.js               # telas e fluxo
│   └── vendor/              # GSAP, SortableJS, confetti, Firebase
├── icons/
├── OPCOES.md                # todas as listas, legíveis
└── README.md
```

### Como a sincronização evita conflitos

- Cada pessoa grava **só a própria parte** (`session:<cat>:p1` / `:p2`): preparação, swipes e ordem. Os dois podem fazer swipe ao mesmo tempo sem apagar nada do outro.
- A parte comum (`session:<cat>:meta`: baralho, lotes, rodada) só muda em passos que dão o **mesmo resultado nos dois celulares**. O sorteio usa uma semente da sessão, então os dois chegam ao mesmo baralho mesmo se calcularem juntos.
- As opções ficam num mapa `id → opção`, e cada inclusão grava só aquela opção. Duas pessoas adicionando ao mesmo tempo não se atrapalham.
- Para usar outro banco (Supabase, uma API sua…), escreva um adaptador com `get`, `set`, `patch`, `remove`, `clear`, `watch` e `onStatus` em `js/storage.js`.

---

## Como a compatibilidade é calculada

- **Ordem final:** cada pessoa dá N pontos para a 1ª opção, N−1 para a 2ª e assim por diante. A ordem final é pela soma, e o desempate é pela maior compatibilidade.
- **Compatibilidade de cada opção:** todo match já começa com 50% (os dois curtiram). Os outros 50% dependem da distância entre as posições: mesma posição = 100%, extremos opostos = 50%.
- **Sintonia geral:** média das compatibilidades.

---

## Decisões que tomei

- **"Outros" = admin** (PIN 9090). É o único caminho para o admin, como pedido. Quando houver mais usuários, eles podem entrar ali.
- **Login vale até fechar o app** (fica guardado na aba). Num celular compartilhado, use **Sair** ou **Trocar de pessoa**.
- **Firebase** como banco. O GitHub Pages só serve arquivos e não guarda dados, e o Firebase tem plano grátis, tempo real e não precisa de servidor próprio.
- **Código do casal fora do código do site.** O repositório é público, então o código que dá acesso aos dados é criado no app e passado por link.
- **Salvar rodada** guarda no histórico só os matches (nunca o que alguém passou). As opções já vistas ficam de fora até alguém usar **Refazer do zero**.
- **"Quero mais opções" na rodada 2+** também só sorteia opções ainda não vistas.
- **Tema claro/escuro** é escolhido em cada celular. Nomes, PINs e listas são compartilhados.
- **Atualizações das listas:** opções padrão novas entram sozinhas. O que vocês editaram fica como está, e o que removeram não volta.

### Privacidade, com sinceridade

- O app **nunca mostra** o que o outro passou. Mas os dados ficam no espaço do casal, e alguém com o link e conhecimento técnico conseguiria ler as respostas. O PIN separa a vez de cada um, mas não é criptografia.
- O backup (Admin → Dados → Exportar) leva só as listas e os nomes: nada de PINs, histórico ou escolhas.

---

## Sugestões para a próxima versão

1. **Login de verdade** (Firebase Auth com e-mail ou Google) no lugar do link do casal, e regras que liberam o espaço só para as duas contas.
2. **Respostas do Picante cifradas**, com o match calculado sem que um celular receba as respostas do outro.
3. **Notificações** ("A Vitória terminou o swipe! 💘") via Firebase Cloud Messaging.
4. **Mais usuários em "Outros"** (amigos, um segundo casal) com espaços separados.
5. **Filtros na preparação**: só delivery, só ao ar livre, nível de intensidade no Picante.
6. **Estatísticas do histórico**: categorias mais jogadas, opções que mais deram match.
7. **Fotos nos cartões** e atalhos para mapa ou delivery da opção vencedora.
8. **Testes automáticos no próprio GitHub Actions** (Playwright + emulador do Firebase) antes de publicar.
