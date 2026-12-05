# Migrações do Supabase

Os arquivos SQL deste diretório são a fonte versionada do schema. Nomeie cada
alteração com um número crescente e uma descrição curta, por exemplo:
`0002_add_recurring_transactions.sql`. Não edite uma migração já aplicada;
crie sempre um novo arquivo.

## Fluxo para dev e produção

1. Crie e valide a migração no projeto Supabase de `dev` (ou no Supabase local).
   Execute o SQL pelo SQL Editor ou use o Supabase CLI vinculado ao projeto de
   desenvolvimento.
2. Faça commit da migração e abra o Pull Request de `dev` para `main`.
3. Após revisão/merge, aplique a mesma migração no projeto Supabase de produção,
   em ordem numérica, pelo SQL Editor ou pelo CLI explicitamente vinculado ao
   projeto de produção.

O Supabase não aplica essas migrações automaticamente por meio do GitHub. Antes
de executar, confirme no painel/CLI qual projeto está selecionado: `dev` e
`main` devem usar projetos e credenciais separados. Com o CLI, mantenha os
project refs isolados e use `supabase db push` após vincular o projeto correto;
não aponte o projeto de produção durante a validação de `dev`.
