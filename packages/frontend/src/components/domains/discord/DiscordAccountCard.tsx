import { css } from '@linaria/core';
import { useAtom } from 'jotai';

import type { DiscordAccount } from '@/types/discord-account';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Stack } from '@/components/ui/Stack';
import { URL_DISCORD } from '@/consts';
import { useWithSpinner } from '@/hooks/useWithSpinner';
import { useAPI } from '@/services/api';
import { DISCORD_AUTH_STATE_STORAGE_KEY, discordAccountsAtom } from '@/states/discord';

const accountStyle = css`
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--background);
`;

const AccountStatusChip: React.FC<{ account: DiscordAccount }> = ({ account }) => {
  if (account.status === 'unlinking') return <Chip variant="dimmed">解除処理中</Chip>;
  switch (account.role) {
    case 'granted': return <Chip variant="success">ロール付与済み</Chip>;
    case 'missing': return <Chip variant="warning">ロール未付与</Chip>;
    case 'not-member': return <Chip variant="warning">サーバー未参加</Chip>;
    case 'unknown': return <Chip variant="dimmed">ロールの状態を取得できません</Chip>;
  }
};

type AccountItemProps = {
  account: DiscordAccount;
  onLink: () => void;
  onSyncRole: () => void;
  onUnlink: () => void;
  onRetryUnlink: () => void;
};

const AccountItem: React.FC<AccountItemProps> = ({ account, onLink, onSyncRole, onUnlink, onRetryUnlink }) => (
  <Stack as="li" gap={2} className={accountStyle}>
    <Stack direction="horizontal" gap={2} align="center" justify="between" wrap>
      <Stack direction="horizontal" gap={2} align="center" wrap>
        <b>{account.username}</b>
        <AccountStatusChip account={account} />
      </Stack>
      {account.status === 'linked' && (
        <Stack direction="horizontal" gap={2} wrap>
          {account.role !== 'granted' && (
            <Button size="sm" variant="primary" onClick={onSyncRole} aria-label={`${account.username} にロールを付与`}>ロールを付与</Button>
          )}
          <Button size="sm" onClick={onUnlink} aria-label={`${account.username} の連携を解除`}>連携を解除</Button>
        </Stack>
      )}
      {account.status === 'unlinking' && (
        <Stack direction="horizontal" gap={2} wrap>
          <Button size="sm" onClick={onRetryUnlink} aria-label={`${account.username} の解除を再試行`}>解除を再試行</Button>
          <Button size="sm" onClick={onLink} aria-label={`${account.username} をもう一度連携`}>もう一度連携</Button>
        </Stack>
      )}
    </Stack>
    {account.status === 'unlinking' && (
      <p className="lu-m-0">
        ロールを外せなかったため、解除が完了していません。翌日までに自動で再試行します。もう一度連携する場合は、Discordの認可画面でこのアカウントを選んでください。
      </p>
    )}
    {account.status === 'linked' && account.role === 'not-member' && (
      <p className="lu-m-0">
        このアカウントで
        <a href={URL_DISCORD} target="_blank" rel="noreferrer noopener">Discordサーバーに参加</a>
        してから、「ロールを付与」を押してください。
      </p>
    )}
  </Stack>
);

const listStyle = css`
  margin: 0;
  padding: 0;
  list-style: none;
`;

/**
 * Discord アカウントの連携と解除を行うカード。連携機能が利用できない場合は何も表示しません。
 */
export const DiscordAccountCard: React.FC = () => {
  const [{ data, refetch }] = useAtom(discordAccountsAtom);
  const api = useAPI();
  const withSpinner = useWithSpinner();

  if (!data?.available) return null;
  const { accounts, limit } = data;

  const run = (failureMessage: string, action: () => Promise<void>) => withSpinner(async () => {
    try {
      await action();
    } catch (e) {
      console.error(e);
      alert(`${failureMessage}\n\n技術情報: ` + (e instanceof Error ? e.message : e));
    }
  });

  const link = () => run('連携を開始できませんでした。', async () => {
    const { url, state } = await api.authorizeDiscord();
    // 戻ってきたときに、自分が開始した連携かどうかを照合するために保存する
    sessionStorage.setItem(DISCORD_AUTH_STATE_STORAGE_KEY, state);
    location.href = url;
  });

  const syncRole = (account: DiscordAccount) => run('ロールの付与に失敗しました。', async () => {
    await api.syncDiscordRole(account.id);
    await refetch();
  });

  const unlink = (account: DiscordAccount) => {
    if (!confirm(`Discordアカウント「${account.username}」との連携を解除しますか？\n\nDiscordサーバーのロールも外れます。`)) return;
    return run('連携の解除に失敗しました。', async () => {
      await api.unlinkDiscord(account.id);
      await refetch();
    });
  };

  const retryUnlink = (account: DiscordAccount) => run('連携の解除に失敗しました。', async () => {
    await api.unlinkDiscord(account.id);
    const { data: latest } = await refetch();
    if (latest?.accounts.some(a => a.id === account.id)) {
      alert('まだロールを外せませんでした。時間をおいてもう一度お試しください。');
    }
  });

  return (
    <Card>
      <Card.Title><i className="bi bi-discord" /> Discord連携</Card.Title>
      <Card.Text className="lu-text-dimmed">
        Discordアカウントを連携すると、シュリンピアのDiscordサーバーで専用のロールが付与されます。{limit}個まで連携できます。
      </Card.Text>
      <Stack gap={4}>
        {accounts.length > 0 && (
          <Stack as="ul" gap={2} className={listStyle}>
            {accounts.map(account => (
              <AccountItem
                key={account.id}
                account={account}
                onLink={link}
                onSyncRole={() => syncRole(account)}
                onUnlink={() => unlink(account)}
                onRetryUnlink={() => retryUnlink(account)}
              />
            ))}
          </Stack>
        )}
        {accounts.length < limit && (
          <div>
            <Button variant={accounts.length === 0 ? 'primary' : 'default'} onClick={link}>
              <i className="bi bi-discord" /> {accounts.length === 0 ? 'Discordと連携' : '別のアカウントを連携'}
            </Button>
            {accounts.length > 0 && (
              <p className="lu-text-dimmed lu-text-small lu-mt-2 lu-mb-0">
                Discordの認可画面で、追加するアカウントに切り替えてください。
              </p>
            )}
          </div>
        )}
      </Stack>
    </Card>
  );
};
