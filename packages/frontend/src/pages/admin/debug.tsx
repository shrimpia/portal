import { useAtom } from 'jotai';
import React, { useCallback, useMemo, useState } from 'react';

import { AdminContainer } from '@/components/domains/admin/AdminContainer';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Switch } from '@/components/ui/Choice';
import { Stack } from '@/components/ui/Stack';
import { Textfield } from '@/components/ui/Textfield';
import { useAPI } from '@/services/api';
import { allHintsAtom } from '@/states/hints';
import { userAtom } from '@/states/user';

const IndexPage = () => {  
  const [isLoadingTriggerDailyEmojiSummary, setLoadingTriggerDailyEmojiSummary] = useState(false);
  const [{data: user}] = useAtom(userAtom);
  const api = useAPI();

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

  return user ? (
    <AdminContainer mode="admin">
      <Stack gap={4}>
        <Button disabled={isLoadingTriggerDailyEmojiSummary} onClick={onTriggerDailyEmojiSummary}>
          Trigger daily-emoji-summary
        </Button>
      </Stack>
    </AdminContainer>
  ) : null;
};

export default IndexPage;
