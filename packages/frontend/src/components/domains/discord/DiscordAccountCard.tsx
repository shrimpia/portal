import { useAtom } from 'jotai';

import type { DiscordAccount } from '@/types/discord-account';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Stack } from '@/components/ui/Stack';
import { URL_DISCORD } from '@/consts';
import { useWithSpinner } from '@/hooks/useWithSpinner';
import { useAPI } from '@/services/api';
import { DISCORD_AUTH_STATE_STORAGE_KEY, discordAccountAtom } from '@/states/discord';

const AccountStatusChip: React.FC<{ account: DiscordAccount }> = ({ account }) => {
  if (account.status === 'unlinking') return <Chip variant="dimmed">解除処理中</Chip>;
  switch (account.role) {
    case 'granted': return <Chip variant="success">ロール付与済み</Chip>;
    case 'missing': return <Chip variant="warning">ロール未付与</Chip>;
    case 'not-member': return <Chip variant="warning">サーバー未参加</Chip>;
    case 'unknown': return <Chip variant="dimmed">ロールの状態を取得できません</Chip>;
  }
};

/**
 * Discord アカウントの連携と解除を行うカード。連携機能が利用できない場合は何も表示しません。
 */
export const DiscordAccountCard: React.FC = () => {
  const [{ data, refetch }] = useAtom(discordAccountAtom);
  const api = useAPI();
  const withSpinner = useWithSpinner();

  if (!data?.available) return null;
  const { account } = data;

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

  const syncRole = () => run('ロールの付与に失敗しました。', async () => {
    await api.syncDiscordRole();
    await refetch();
  });

  const unlink = () => {
    if (!confirm('Discordアカウントとの連携を解除しますか？\n\nDiscordサーバーのロールも外れます。')) return;
    return run('連携の解除に失敗しました。', async () => {
      await api.unlinkDiscord();
      await refetch();
    });
  };

  return (
    <Card>
      <Card.Title><i className="bi bi-discord" /> Discord連携</Card.Title>
      <Card.Text className="lu-text-dimmed">
        Discordアカウントを連携すると、シュリンピアのDiscordサーバーで専用のロールが付与されます。
      </Card.Text>
      {account ? (
        <Stack gap={4}>
          <Stack direction="horizontal" gap={2} align="center" wrap>
            <b>{account.username}</b>
            <AccountStatusChip account={account} />
          </Stack>
          {account.status === 'unlinking' ? (
            <>
              <p className="lu-m-0">ロールを外せなかったため、解除が完了していません。翌日までに自動で再試行します。</p>
              <div>
                <Button onClick={link}>
                  <i className="bi bi-discord" /> もう一度連携
                </Button>
              </div>
            </>
          ) : (
            <>
              {account.role === 'not-member' && (
                <p className="lu-m-0">
                  <a href={URL_DISCORD} target="_blank" rel="noreferrer noopener">Discordサーバーに参加</a>
                  してから、「ロールを付与」を押してください。
                </p>
              )}
              <Stack direction="horizontal" gap={2} wrap>
                {account.role !== 'granted' && (
                  <Button variant="primary" onClick={syncRole}>ロールを付与</Button>
                )}
                <Button onClick={unlink}>連携を解除</Button>
              </Stack>
            </>
          )}
        </Stack>
      ) : (
        <Button variant="primary" onClick={link}>
          <i className="bi bi-discord" /> Discordと連携
        </Button>
      )}
    </Card>
  );
};
