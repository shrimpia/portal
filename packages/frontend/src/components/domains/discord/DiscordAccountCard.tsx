import { css } from '@linaria/core';
import { useAtom } from 'jotai';

import type { DiscordAccount } from '@/types/discord-account';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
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

const AccountWarningContainer: React.FC<React.PropsWithChildren> = ({ children }) => (
  <p className="lu-m-0 lu-text-warning lu-text-small">
    <i className="bi bi-exclamation-triangle-fill" /> {children}
  </p>
);

const AccountWarning: React.FC<{ account: DiscordAccount }> = ({ account }) => {
  if (account.status === 'unlinking') return (
    <AccountWarningContainer>
      ロール解除はまだ完了していません。通常、翌日までに自動で再試行されます。<br/>
      もう一度連携する場合は、Discord側の認可画面でこのアカウントを選んでください。
    </AccountWarningContainer>
  );
  switch (account.role) {
    case 'granted': return null; // 連携が承認済みなら言うことはない
    case 'missing': return (
      <AccountWarningContainer>
        ロールがまだ付与されていません。通常、連携時にサーバーにいない時などに起こります。<br/>翌日までに自動付与されますが、お急ぎの場合は「ロールを付与」ボタンを押してください。
      </AccountWarningContainer>
    );
    case 'not-member': return (
      <AccountWarningContainer>
        Discordサーバーにまだ参加していません。<br/>
        お手数ですが、このアカウントで
        <a href={URL_DISCORD} target="_blank" rel="noreferrer noopener">サーバーに参加</a>
        し、改めて「ロールを付与」を押してください。
      </AccountWarningContainer>
    );
    case 'unknown': return (
      <AccountWarningContainer>
        現在、アカウントの状態を取得できません。時間をおいて、ページを再読み込みしてください。
      </AccountWarningContainer>
    );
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
    <AccountWarning account={account} />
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

  const remaining = Math.max(0, limit - accounts.length);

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
      <Card.Text>
        Discordアカウントを連携すると、シュリンピアDiscordサーバーでロールが付与され、通話などの機能が解放されます。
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
        <div>
          <Button onClick={link} disabled={remaining === 0}>
            {remaining > 0
              ? <><i className="bi bi-plus-lg" /> アカウントを連携 (のこり{remaining}つ)</>
              : <><i className="bi bi-x-lg" /> 連携可能数に達しました</>
            }
          </Button>
        </div>
      </Stack>
    </Card>
  );
};
