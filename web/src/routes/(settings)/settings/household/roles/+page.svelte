<!--
  Roller og tilgang (admins): what each role may do in this household. Administrators may
  always do everything; for members and limited members each action is «Alle», «Egne» (what
  they added themselves) or «Ingen», saved as soon as it is chosen. Members and the
  household's settings are always for admins. «Tilbakestill» goes back to the defaults. The
  server checks every action (backend domain/auth/permissions.ts).
-->
<script lang="ts">
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import ShieldHalf from '@lucide/svelte/icons/shield-half';
  import UserLock from '@lucide/svelte/icons/user-lock';
  import Users from '@lucide/svelte/icons/users';
  import {
    DEFAULT_PERMISSIONS,
    PermissionScope,
    type AdjustableRole,
    type MatrixAction
  } from '#contracts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import { permissionsQuery, resetPermissions, setPermission } from '#lib/api/queries/household.ts';
  import { v2Path } from '#lib/domain/nav.ts';
  import {
    actionRows,
    ADJUSTABLE_ROLES,
    roleText,
    scopeOptions,
    scopeText
  } from '#lib/domain/permissions.ts';
  import { isAdmin } from '#lib/domain/settings.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Checkbox from '#lib/ui/Checkbox.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import Tag from '#lib/ui/Tag.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const me = createQuery(() => meQuery());
  const admin = $derived(isAdmin(me.data?.user));
  const matrix = createQuery(() => ({ ...permissionsQuery(), enabled: admin }));
  const set = createMutation(() => setPermission);
  const reset = createMutation(() => resetPermissions);

  const back = $derived({
    href: v2Path('/settings/household'),
    label: t('household.pageTitle')
  });
  const rows = $derived(actionRows());
  const roles = [
    { label: t('household.roleAdmin'), hint: t('permissions.admin'), icon: ShieldCheck },
    { label: t('household.roleMember'), hint: t('permissions.member'), icon: Users },
    { label: t('household.roleLimited'), hint: t('permissions.limited'), icon: UserLock }
  ];

  /** Whether any role's choice for this action differs from the default. */
  function changed(action: MatrixAction): boolean {
    const now = matrix.data?.roles;
    return Boolean(
      now &&
      ADJUSTABLE_ROLES.some((role) => now[role][action] !== DEFAULT_PERMISSIONS[role][action])
    );
  }

  function choose(role: AdjustableRole, action: MatrixAction, label: string, value: string) {
    const scope = PermissionScope.parse(value);
    set.mutate(
      { role, action, scope },
      {
        onSuccess: () =>
          toast(
            t('permissions.saved', {
              action: label,
              role: roleText(role).toLowerCase(),
              scope: scopeText(scope).toLowerCase()
            }),
            { tone: 'ok' }
          )
      }
    );
  }

  async function backToDefaults() {
    const ok = await confirmDialog({
      title: t('permissions.resetConfirm'),
      text: t('permissions.resetText'),
      confirmLabel: t('permissions.reset')
    });
    if (!ok) return;
    reset.mutate(undefined, {
      onSuccess: () => toast(t('permissions.resetDone'), { tone: 'ok' })
    });
  }
</script>

<PageHeader title={t('permissions.title')} {back} />

<div class="cards">
  {#if me.data && !admin}
    <Card>
      <EmptyState
        icon={ShieldHalf}
        title={t('household.adminOnly')}
        text={t('household.adminOnlyText')}
      />
    </Card>
  {:else}
    <Card pad>
      <p class="intro">{t('permissions.intro')}</p>
    </Card>

    <Card title={t('permissions.rolesCard')}>
      {#each roles as role (role.label)}
        <SettingRow label={role.label} hint={role.hint} icon={role.icon} />
      {/each}
    </Card>

    <Card title={t('permissions.actionsCard')} icon={ShieldHalf}>
      {#snippet action()}
        <Button size="sm" icon={RotateCcw} loading={reset.isPending} onclick={backToDefaults}>
          {t('permissions.reset')}
        </Button>
      {/snippet}
      {#if matrix.data}
        {@const now = matrix.data.roles}
        <div class="head" aria-hidden="true">
          {#each ADJUSTABLE_ROLES as role (role)}<span>{roleText(role)}</span>{/each}
        </div>
        {#each rows as row (row.action)}
          {@const ownable = scopeOptions(row.action).some((o) => o.value === 'own')}
          <SettingRow
            label={row.label}
            hint={changed(row.action) ? `${row.hint} · ${t('permissions.changed')}` : row.hint}
          >
            {#snippet control()}
              <div class="scopes">
                {#each ADJUSTABLE_ROLES as role (role)}
                  {@const scope = now[role][row.action]}
                  <div class="cell" data-role={role} data-action={row.action}>
                    <Checkbox
                      label={t('permissions.allowed', { role: roleText(role), action: row.label })}
                      hideLabel
                      checked={scope !== 'none'}
                      onchange={(e: Event & { currentTarget: HTMLInputElement }) =>
                        choose(
                          role,
                          row.action,
                          row.label,
                          e.currentTarget.checked ? 'all' : 'none'
                        )}
                    />
                    {#if ownable}
                      <Checkbox
                        small
                        label={t('permissions.onlyOwn')}
                        checked={scope === 'own'}
                        disabled={scope === 'none'}
                        onchange={(e: Event & { currentTarget: HTMLInputElement }) =>
                          choose(
                            role,
                            row.action,
                            row.label,
                            e.currentTarget.checked ? 'own' : 'all'
                          )}
                      />
                    {/if}
                  </div>
                {/each}
              </div>
            {/snippet}
          </SettingRow>
        {/each}
        <SettingRow label={t('permissions.adminOnlyRow')} hint={t('permissions.adminOnlyHint')}>
          {#snippet control()}<Tag>{t('permissions.adminOnly')}</Tag>{/snippet}
        </SettingRow>
      {:else if matrix.isError}
        <EmptyState compact title={errorText(matrix.error)} />
      {:else}
        <div class="loading" aria-hidden="true"><Skeleton lines={6} /></div>
      {/if}
    </Card>

    <p class="note">{t('permissions.noOwn')}</p>
  {/if}
</div>

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  .intro {
    margin: 0;
    color: var(--text-2);
  }

  .note {
    margin: 0;
    padding: 0 var(--s2);
    color: var(--text-2);
    font-size: var(--t-sm);
  }

  /* Two narrow columns, Medlem and Begrenset, named once at the top. */
  .head,
  .scopes {
    display: flex;
    gap: var(--s2);
  }

  /* At the right also when the row stacks on a phone, under the names at the top. */
  .scopes {
    margin-left: auto;
  }

  .head {
    justify-content: flex-end;
    padding: 0 var(--card-pad) var(--s1);
    color: var(--text-3);
    font-size: var(--t-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .head > span,
  .cell {
    width: 6.5rem;
    text-align: center;
  }

  .cell {
    display: grid;
    justify-items: center;
    align-content: center;
  }

  .loading {
    padding: var(--s3) var(--card-pad);
  }
</style>
