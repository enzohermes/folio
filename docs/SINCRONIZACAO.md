# Sincronização com o seu próprio banco

O Vinco não tem servidor próprio. Para sincronizar, você cria um projeto no [Supabase](https://supabase.com) (o plano gratuito atende ao uso pessoal) e aponta o app para ele. As notas ficam na **sua** conta.

Leva cerca de 10 minutos.

## 1. Criar o projeto

1. Entre em [supabase.com](https://supabase.com) e clique em **New project**.
2. Escolha um nome, uma senha de banco (guarde-a) e a região mais próxima.
3. Espere o projeto ficar pronto.

## 2. Criar as tabelas

1. No menu, abra **SQL Editor › New query**.
2. Copie todo o conteúdo de [`supabase/schema.sql`](../supabase/schema.sql), cole e clique em **Run**.

O script cria:

| Item | Para quê |
| --- | --- |
| `folio_notes` | Notas, pastas e marcações |
| `folio_profiles` | Verificador da senha do cofre (nunca a senha) |
| Bucket `folio-attachments` | Cópia dos anexos |
| Regras de Row Level Security | Cada conta só enxerga os próprios dados |

Pode rodar o script de novo sem perder dados.

<details>
<summary>Prefere a linha de comando?</summary>

Com a [Supabase CLI](https://supabase.com/docs/guides/cli), na pasta do repositório:

```bash
supabase login
supabase link --project-ref SEU_PROJECT_REF
supabase db push
```

</details>

## 3. Preparar o login

Em **Authentication › Sign In / Providers**, deixe **Email** ativado. Para uso pessoal, você pode desligar **Confirm email** e entrar sem confirmar pelo e-mail.

## 4. Copiar os dois dados do projeto

Em **Project Settings**:

| Campo no Vinco | Onde está no Supabase |
| --- | --- |
| Project URL | **Data API › Project URL** (`https://xxxx.supabase.co`) |
| Anon Public Key | **API Keys**: chave `anon` / `publishable` |

> **Nunca** use a chave `service_role` ou `secret`. Ela ignora todas as regras de segurança.

## 5. Conectar o Vinco

1. Abra **Configurações** (`Ctrl+,`) **› Conta**.
2. Em **Seu servidor Supabase**, cole a URL e a chave.
3. Digite um e-mail e uma senha (mínimo de 6 caracteres).
4. Na primeira vez, clique em **Criar conta**; nos outros aparelhos, em **Entrar**.

## 6. Fechar as inscrições (recomendado)

Depois de criar a sua conta, desligue **Allow new users to sign up** em **Authentication › Sign In / Providers**. Assim ninguém mais cria contas no seu projeto, mesmo que conheça a URL e a chave.

## No iPhone

Veja [IPHONE.md](IPHONE.md).

## Escolher o que sincronizar

Ao clicar em **Sincronizar agora** (ou no selo de nuvem no rodapé), o Vinco compara os dois lados sem alterar nenhuma nota e mostra:

| Parte | O que é |
| --- | --- |
| Caminhos | A pasta de notas deste aparelho (com **Alterar** no Windows) e o seu servidor |
| Fluxo | Enviar e receber, só enviar ou só receber |
| Resumo | Quantas notas vão em cada sentido, quantas são novas e o tamanho |
| Pastas | Quais entram, com o tamanho de cada uma e as notas pendentes |

A escolha de pastas é guardada e vale também para a sincronização automática. O fluxo vale só para aquela vez. Uma pasta desmarcada não é apagada de nenhum lado; ao marcá-la de novo, o que faltou é sincronizado.

## O que é sincronizado

| Sincroniza | Observação |
| --- | --- |
| Título, texto, pasta, fixada, favorita e lixeira | Só o que mudou, ao abrir, ocultar ou pausar a escrita |
| Notas protegidas | Viajam criptografadas; use a mesma senha do cofre |
| Conflitos | Se a nota mudou em dois aparelhos, as duas versões são mantidas |

**Ainda não sincroniza:**

- Anexos são **enviados** pelo Windows para o seu bucket, mas não são baixados nos outros aparelhos.
- A data vinculada ao calendário fica só no aparelho.
- Temas e configurações.

## Problemas comuns

| Sintoma | Solução |
| --- | --- |
| "Informe a URL do projeto Supabase e a Anon Key" | Preencha **Seu servidor Supabase** |
| "Conta criada! Confirme seu e-mail" | Confirme pelo link ou desligue **Confirm email** |
| Erro 404 ou tabela inexistente ao sincronizar | Rode o `schema.sql` no projeto certo |
| Um aparelho ignora as pastas escolhidas | A escolha é de cada aparelho, e versões antigas sincronizam tudo |
| Não consegue criar conta | Reative as inscrições por um momento |
| Projeto gratuito pausado | Reative-o no painel do Supabase |
