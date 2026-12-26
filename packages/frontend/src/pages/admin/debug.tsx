import { useAtom } from 'jotai';
import React, { useCallback, useMemo, useState } from 'react';

import { AdminContainer } from '@/components/domains/admin/AdminContainer';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Switch } from '@/components/ui/Choice';
import { Stack } from '@/components/ui/Stack';
import { Textfield } from '@/components/ui/Textfield';
import { useWithSpinner } from '@/hooks/useWithSpinner';
import { useAPI } from '@/services/api';
import { allHintsAtom } from '@/states/hints';
import { userAtom } from '@/states/user';

const IndexPage = () => {  
  const [isLoadingTriggerDailyEmojiSummary, setLoadingTriggerDailyEmojiSummary] = useState(false);
  const [{data: user}] = useAtom(userAtom);
  const api = useAPI();
  const withSpinner = useWithSpinner();

  const onTriggerDailyEmojiSummary = async () => {
    if (isLoadingTriggerDailyEmojiSummary) return;
    
    setLoadingTriggerDailyEmojiSummary(true);
    try {
      await api.admin.debugTriggerDailyEmojiSummary();
    } catch(e) {
      alert('失敗');
    } finally {
      setLoadingTriggerDailyEmojiSummary(false);
    }
  };

  const onTriggerDiscordAccountCheck = () => {
    if (!confirm('Discord連携のチェックを強制実行しますか？\n\nMisskeyアカウントが見つからない連携を、件数の上限なしで解除します。')) return;
    return withSpinner(async () => {
      try {
        const { problems } = await api.admin.debugTriggerDiscordAccountCheck();
        alert(problems.length > 0 ? `問題が起きました。\n\n${problems.join('\n')}` : '完了');
      } catch (e) {
        console.error(e);
        alert('失敗');
      }
    });
  };

  return user ? (
    <AdminContainer mode="admin">
      <Stack gap={4}>
        <Button disabled={isLoadingTriggerDailyEmojiSummary} onClick={onTriggerDailyEmojiSummary}>
          Trigger daily-emoji-summary
        </Button>
        <Button onClick={onTriggerDiscordAccountCheck}>
          Trigger discord-account-check (force)
        </Button>
      </Stack>
    </AdminContainer>
  ) : null;
};

export default IndexPage;
