<!--
  Husstand og medlemmer (admins): the household's name, everyone in it (with and without
  login, and those invited), and what an admin can do with each from the ⋯ menu: edit,
  change the role, turn sign-in on or off, link them to their person, send a new invitation
  link or withdraw it. «Legg til medlem» invites by link. The list flows with the page.
  Household security (trusted networks, who is signed in) and «Roller og tilgang» (what
  members and limited members may do) are their own pages.
-->
<script lang="ts">
  import type { Component } from 'svelte';
  import { createMutation, createQuery } from '@tanstack/svelte-query';
  import House from '@lucide/svelte/icons/house';
  import Link2 from '@lucide/svelte/icons/link-2';
  import Pencil from '@lucide/svelte/icons/pencil';
  import Send from '@lucide/svelte/icons/send';
  import ShieldCheck from '@lucide/svelte/icons/shield-check';
  import ShieldHalf from '@lucide/svelte/icons/shield-half';
  import UserCheck from '@lucide/svelte/icons/user-check';
  import UserLock from '@lucide/svelte/icons/user-lock';
  import UserPlus from '@lucide/svelte/icons/user-plus';
  import UserRound from '@lucide/svelte/icons/user-round';
  import UserX from '@lucide/svelte/icons/user-x';
  import Users from '@lucide/svelte/icons/users';
  import X from '@lucide/svelte/icons/x';
  import type { HouseholdRole, MemberAccount } from '#contracts';
  import { meQuery } from '#lib/api/queries/auth.ts';
  import {
    changeMember,
    linkMember,
    membersQuery,
    revokeInvitation
  } from '#lib/api/queries/household.ts';
  import HouseholdMemberRow from '#lib/domain/HouseholdMemberRow.svelte';
  import HouseholdMemberSheet from '#lib/domain/HouseholdMemberSheet.svelte';
  import HouseholdNameSheet from '#lib/domain/HouseholdNameSheet.svelte';
  import { canToggleLogin, sortMembers } from '#lib/domain/household.ts';
  import InviteSheet from '#lib/domain/InviteSheet.svelte';
  import { v2Path } from '#lib/domain/nav.ts';
  import { fullName } from '#lib/domain/people.ts';
  import ResendInviteSheet from '#lib/domain/ResendInviteSheet.svelte';
  import { isAdmin } from '#lib/domain/settings.ts';
  import { errorText } from '#lib/domain/error-text.ts';
  import { t } from '#lib/i18n/i18n.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Card from '#lib/ui/Card.svelte';
  import { confirmDialog } from '#lib/ui/confirm.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import List from '#lib/ui/List.svelte';
  import type { MenuItem } from '#lib/ui/menu.ts';
  import PageHeader from '#lib/ui/PageHeader.svelte';
  import Row from '#lib/ui/Row.svelte';
  import SettingRow from '#lib/ui/SettingRow.svelte';
  import Skeleton from '#lib/ui/Skeleton.svelte';
  import { toast } from '#lib/ui/toast.svelte.ts';

  const me = createQuery(() => meQuery());
  const admin = $derived(isAdmin(me.data?.user));
  const members = createQuery(() => ({ ...membersQuery(), enabled: admin }));
  const change = createMutation(() => changeMember);
  const link = createMutation(() => linkMember);
  const revoke = createMutation(() => revokeInvitation);

  const back = $derived({ href: v2Path('/settings'), label: t('shell.nav.settings') });
  const selfUuid = $derived(me.data?.user.uuid);
  const list = $derived(sortMembers(members.data?.members ?? []));
  const linked = $derived(
    list.flatMap((m) => (m.linked_contact_uuid ? [m.linked_contact_uuid] : []))
  );

  let renaming = $state(false);
  let inviting = $state(false);
  let editing = $state<MemberAccount | null>(null);
  let editOpen = $state(false);
  let resending = $state<MemberAccount | null>(null);
  let resendOpen = $state(false);

  function edit(m: MemberAccount) {
    editing = m;
    editOpen = true;
  }

  function sendAgain(m: MemberAccount) {
    resending = m;
    resendOpen = true;
  }

  async function turnOff(m: MemberAccount) {
    const name = fullName(m);
    const ok = await confirmDialog({
      title: t('household.deactivateConfirm', { name }),
      text: t('household.deactivateText', { name }),
      confirmLabel: t('household.deactivate'),
      danger: true
    });
    if (ok) change.mutate({ uuid: m.uuid, is_active: false });
  }

  async function withdraw(m: MemberAccount) {
    const name = fullName(m);
    const ok = await confirmDialog({
      title: t('household.revokeConfirm', { name }),
      text: t('household.revokeText'),
      confirmLabel: t('household.revoke'),
      danger: true
    });
    if (!ok) return;
    revoke.mutate(
      { uuid: m.uuid },
      { onSuccess: () => toast(t('household.revoked'), { tone: 'ok' }) }
    );
  }

  function menuFor(m: MemberAccount): MenuItem[] {
    const items: MenuItem[] = [
      { label: t('household.edit'), icon: Pencil, onselect: () => edit(m) }
    ];
    if (m.linked_contact_uuid) {
      items.push({
        label: t('household.openPerson'),
        icon: UserRound,
        href: v2Path(`/contacts/${m.linked_contact_uuid}`)
      });
    } else if (m.suggested_contact) {
      const suggested = m.suggested_contact;
      items.push({
        label: t('household.linkTo', { name: fullName(suggested) }),
        icon: Link2,
        onselect: () =>
          link.mutate(
            { uuid: m.uuid, contactUuid: suggested.uuid },
            { onSuccess: () => toast(t('household.linked', { name: fullName(m) }), { tone: 'ok' }) }
          )
      });
    }
    // The other roles (lib/domain/permissions.ts)
    const roles: { role: HouseholdRole; label: string; icon: Component }[] = [
      { role: 'admin', label: t('household.makeAdmin'), icon: ShieldCheck },
      { role: 'member', label: t('household.makeMember'), icon: Users },
      { role: 'limited', label: t('household.makeLimited'), icon: UserLock }
    ];
    for (const { role, label, icon } of roles) {
      if (role !== m.role) {
        items.push({ label, icon, onselect: () => change.mutate({ uuid: m.uuid, role }) });
      }
    }
    if (m.invitation) {
      items.push(
        { separator: true },
        { label: t('household.resend'), icon: Send, onselect: () => sendAgain(m) }
      );
      if (m.invitation.status !== 'revoked') {
        items.push({
          label: t('household.revoke'),
          icon: X,
          danger: true,
          onselect: () => void withdraw(m)
        });
      }
    } else if (canToggleLogin(m, selfUuid)) {
      items.push(
        { separator: true },
        m.is_active
          ? {
              label: t('household.deactivate'),
              icon: UserX,
              danger: true,
              onselect: () => void turnOff(m)
            }
          : {
              label: t('household.activate'),
              icon: UserCheck,
              onselect: () => change.mutate({ uuid: m.uuid, is_active: true })
            }
      );
    }
    return items;
  }
</script>

<PageHeader title={t('household.pageTitle')} {back} />

<div class="cards">
  {#if me.data && !admin}
    <Card>
      <EmptyState
        icon={House}
        title={t('household.adminOnly')}
        text={t('household.adminOnlyText')}
      />
    </Card>
  {:else}
    <Card title={t('household.nameCard')} icon={House}>
      <SettingRow label={t('household.name')} hint={me.data?.user.tenant_name ?? ''}>
        {#snippet control()}
          <Button size="sm" icon={Pencil} onclick={() => (renaming = true)}>
            {t('household.rename')}
          </Button>
        {/snippet}
      </SettingRow>
    </Card>

    <Card
      title={t('household.members')}
      icon={Users}
      count={members.data ? list.length : undefined}
    >
      {#snippet action()}
        <Button size="sm" variant="primary" icon={UserPlus} onclick={() => (inviting = true)}>
          {t('household.addMember')}
        </Button>
      {/snippet}
      {#if members.data}
        <List label={t('household.members')}>
          {#each list as member (member.uuid)}
            <HouseholdMemberRow
              {member}
              self={member.uuid === selfUuid}
              href={member.linked_contact_uuid
                ? v2Path(`/contacts/${member.linked_contact_uuid}`)
                : undefined}
              menu={menuFor(member)}
            />
          {/each}
        </List>
      {:else if members.isError}
        <EmptyState compact title={errorText(members.error)} />
      {:else}
        <div class="loading" aria-hidden="true"><Skeleton lines={4} /></div>
      {/if}
    </Card>

    <Card>
      <List>
        <Row
          title={t('household.securityLink')}
          sub={t('household.securityLinkDesc')}
          href={v2Path('/settings/household/security')}
        >
          {#snippet start()}<ShieldCheck />{/snippet}
        </Row>
        <Row
          title={t('household.rolesLink')}
          sub={t('household.rolesLinkDesc')}
          href={v2Path('/settings/household/roles')}
        >
          {#snippet start()}<ShieldHalf />{/snippet}
        </Row>
      </List>
    </Card>
  {/if}
</div>

<HouseholdNameSheet bind:open={renaming} current={me.data?.user.tenant_name ?? ''} />
<InviteSheet bind:open={inviting} {linked} />
<HouseholdMemberSheet bind:open={editOpen} member={editing} {selfUuid} {linked} />
<ResendInviteSheet bind:open={resendOpen} member={resending} />

<style>
  .cards {
    display: grid;
    gap: var(--s4);
  }

  .loading {
    padding: var(--s3) var(--card-pad);
  }
</style>
