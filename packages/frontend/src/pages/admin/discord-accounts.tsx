import { css } from '@linaria/core';
import { useAtom } from 'jotai';
import groupBy from 'lodash.groupby';
import React, { Suspense, useMemo, useState } from 'react';

import type { AdminDiscordAccount } from '@/types/discord-account';

import { LoadingView } from '@/components/common/LoadingView';
import { AdminContainer } from '@/components/domains/admin/AdminContainer';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { Stack } from '@/components/ui/Stack';
import { Textfield } from '@/components/ui/Textfield';
import { URL_EMPIRE } from '@/consts';
import { useWithSpinner } from '@/hooks/useWithSpinner';
import { useAPI } from '@/services/api';
import { allDiscordAccountsAtom } from '@/states/discord';

const listStyle = css`
  margin: 0;
  padding: 0;
  list-style: none;
`;

const accountStyle = css`
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--background);
  overflow-wrap: anywhere;
`;

const matches = (account: AdminDiscordAccount, query: string) =>
  account.id === query
  || account.username.toLowerCase().includes(query)
  || account.portalUsername.toLowerCase().includes(query);

const AccountItem: React.FC<{ account: AdminDiscordAccount, onUnlink: () => void }> = ({ account, onUnlink }) => (
  <Stack as="li" direction="horizontal" gap={2} align="center" justify="between" wrap className={accountStyle}>
    <div>
      <Stack direction="horizontal" gap={2} align="center" wrap>
        <b>{account.username}</b>
        {account.status === 'linked'
          ? <Chip variant="success">連携済み</Chip>
          : <Chip variant="warning">解除処理中</Chip>}
      </Stack>
      <div className="lu-text-dimmed lu-text-small">
        <div>ID: {account.id}</div>
        <div>連携日時: {new Date(account.createdAt).toLocaleString()}</div>
      </div>
    </div>
    <Button size="sm" variant="danger" onClick={onUnlink}>
      {account.status === 'linked' ? '連携を解除' : '解除を再試行'}
    </Button>
  </Stack>
);

const DiscordAccountList: React.FC = () => {
  const [{ data: accounts, refetch }] = useAtom(allDiscordAccountsAtom);
  const [searchText, setSearchText] = useState('');
  const api = useAPI();
  const withSpinner = useWithSpinner();

  // 一致した連携だけでなく、同じユーザーの他の連携もまとめて表示する
  const groups = useMemo(() => {
    const query = searchText.trim().replace(/^@/, '').toLowerCase();
    return Object.values(groupBy(accounts, a => a.portalUserId))
      .filter(group => !query || group.some(a => matches(a, query)));
  }, [accounts, searchText]);

  const unlink = (account: AdminDiscordAccount) => {
    if (!confirm(`@${account.portalUsername} と、Discordアカウント「${account.username}」との連携を解除しますか？\n\nDiscordサーバーのロールも外れます。`)) return;
    return withSpinner(async () => {
      try {
        const { completed } = await api.admin.unlinkDiscordAccount(account.id);
        if (!completed) alert('連携の解除を完了できませんでした。解除処理中のまま残り、次の日次チェックで再試行されます。');
      } catch (e) {
        console.error(e);
        alert('連携の解除に失敗しました。\n\n技術情報: ' + (e instanceof Error ? e.message : e));
      }
      await refetch();
    });
  };

  return (
    <Stack gap={4}>
      <Textfield
        type="search"
        title="検索"
        placeholder="ポータルのユーザー名、Discordのユーザー名またはID"
        value={searchText}
        onChange={e => setSearchText(e.target.value)}
        caption="Discordのユーザー名は連携した時点のものです。変更されている場合は、IDで検索してください。"
      />
      <div className="lu-text-dimmed">{groups.length}人 / {groups.flat().length}件の連携</div>
      {groups.map(group => (
        <Card key={group[0].portalUserId}>
          <Card.Title>
            <a href={`${URL_EMPIRE}/@${group[0].portalUsername}`} target="_blank" rel="noopener noreferrer">
              @{group[0].portalUsername}
            </a>
          </Card.Title>
          <Stack as="ul" gap={2} className={listStyle}>
            {group.map(account => (
              <AccountItem key={account.id} account={account} onUnlink={() => unlink(account)} />
            ))}
          </Stack>
        </Card>
      ))}
      {groups.length === 0 && (
        <div className="lu-text-dimmed lu-text-center">該当する連携はありません</div>
      )}
    </Stack>
  );
};

const DiscordAccountsPage = () => (
  <AdminContainer mode="admin">
    <h1 className="lu-mb-12">Discord連携の管理</h1>
    <Suspense fallback={<LoadingView />}>
      <DiscordAccountList />
    </Suspense>
  </AdminContainer>
);

export default DiscordAccountsPage;
