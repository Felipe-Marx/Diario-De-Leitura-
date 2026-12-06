# Beta interno — Diário de Leitura

## Estado do APK

O build de preview mais recente, anterior a esta atualização, está no [EAS](https://expo.dev/accounts/marxs-team/projects/diario-leitura/builds/bfc6a474-b1e2-4207-80b9-89c9122367e5). Gere e instale um novo APK antes de testar ou compartilhar as mudanças atuais.

Para gerar o APK atualizado, na pasta do projeto:

```powershell
npx eas-cli@latest build --platform android --profile preview
```

Após baixar, instale no Android. Se o sistema pedir, autorize temporariamente a instalação pelo navegador ou gerenciador de arquivos usado.

## Antes de começar

O app não exige conta e mantém livros, notas, perfil, estantes e imagens no aparelho. Exportação de backup é manual e a restauração substitui a biblioteca atual. Faça um backup antes de testar a restauração e avise os testadores que não há sincronização em nuvem.

A pesquisa envia o termo de título/autor à Google Books API e requer internet; o cadastro manual segue disponível offline. A chave `EXPO_PUBLIC_GOOGLE_BOOKS_API_KEY` é incluída no app, portanto não é um segredo. Restrinja-a à API, aos identificadores do app e a cotas.

O gráfico oficial “Powered by Google” está em `assets/images/google-books-powered-by.png`; conferir sua apresentação no aparelho e revisar as [diretrizes de marca da Google Books](https://developers.google.com/books/branding) antes de divulgação pública.

## Roteiro de validação Android

Registre modelo do aparelho, versão do Android, passos, resultado esperado e resultado observado. Remova dados pessoais de capturas e não compartilhe texto privado de anotações.

1. Instale o APK, abra o app, feche-o e abra novamente.
2. Cadastre um livro manualmente e confirme que continua na biblioteca após reiniciar o app.
3. Pesquise um livro online, escolha um resultado, confira título, autor, páginas e capa; abra o link de informações.
4. Teste pesquisa sem resultados e sem conexão; confirme que o cadastro manual continua disponível.
5. Edite título, autor, total de páginas, progresso, datas e formato. Confira status, datas e percentual.
6. Na biblioteca, confirme que não há mais o filtro “Lendo”; abra “Em andamento” e confira que os livros em leitura continuam listados.
7. Avalie um livro com meia estrela (0,5), 3,5 e 4,5 estrelas; confirme que avaliações antigas inteiras continuam iguais, altere a nota, remova a avaliação e confira a exibição na biblioteca.
8. Toque numa capa da faixa horizontal, confira as informações e ações do detalhe e teste a personalização da capa por toque longo.
9. Crie duas estantes e associe o mesmo livro a ambas. Abra cada estante, edite nome/cor/símbolo, escolha uma imagem quadrada própria, troque-a e remova-a.
10. Remova uma estante e confirme que os livros continuam na biblioteca e nas outras estantes.
11. Inicie uma leitura, registre páginas na seção “Em andamento” e confira se ela sai da lista ao concluir o livro.
12. Crie, edite e exclua anotações com e sem número de página.
13. Confira as estatísticas anuais e o mapa de páginas lidas por dia, inclusive depois de registrar leitura.
14. Mude nome, forma de tratamento, meta, tema e avatar; confira a nova imagem do tema Flores e se os textos permanecem legíveis.
15. Escolha uma capa de livro, restaure a capa anterior e teste cancelar/recusar a seleção de imagem.
16. Exporte um backup. Em uma instalação ou biblioteca de teste, restaure-o e confira livros, estantes, avaliações, notas, perfil e imagens. A restauração substitui os dados existentes; preserve o backup original.
17. Confira o gráfico “Powered by Google”, alinhamento dos ícones, textos em tela pequena e mensagens de erro.

## Depois do teste

Corrija bloqueadores antes de convidar mais pessoas. Comece com um grupo pequeno e explique que os dados permanecem no aparelho e precisam ser exportados manualmente para recuperação.

Com as dependências instaladas e Node.js 24, execute `node --test tests/regressions.cjs`. A suíte usa SQLite descartável e simula arquivos e respostas de tela; não acessa a biblioteca real. Rode também `npx tsc --noEmit` e `npx expo lint`. Esses testes não substituem o roteiro no aparelho.

Na rodada em Android, combine três verificações:

- Exporte e restaure a biblioteca fictícia com uma avaliação de 3,5 estrelas, uma anotação e uma estante. Confirme que a nota e os vínculos sobrevivem.
- Cadastre um livro sem datas, confirme que ele aparece no ano atual, registre e corrija o progresso. Compare a página gravada com as estatísticas.
- Abra duas estantes diferentes em rápida sequência, confira os livros da segunda e cancele uma edição com uma imagem escolhida. Confira também o detalhe após editar ou remover um livro.

## iOS e lojas

Para testar em iPhone, configurar credenciais Apple e um build compatível; TestFlight requer conta Apple Developer. Publicação em lojas ainda exige revisar privacidade, licença, metadados, classificação etária, requisitos vigentes e regras da Google Books.
