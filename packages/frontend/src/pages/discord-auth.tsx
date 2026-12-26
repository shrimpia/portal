import { useAtomValue } from 'jotai';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Container } from '@/components/ui/Container';
import { Spinner } from '@/components/ui/Spinner';
import { useLoginGuard } from '@/hooks/useLoginGuard';
import { useQuery } from '@/hooks/useQuery';
import { useAPI } from '@/services/api';
import { DISCORD_AUTH_STATE_STORAGE_KEY } from '@/states/discord';
import { tokenAtom } from '@/states/sessions';

/**
 * Discord の認可画面から戻ってくるページ。
 */
const DiscordAuthPage = () => {
  useLoginGuard();
  const q = useQuery();
  const api = useAPI();
  const navigate = useNavigate();
  const token = useAtomValue(tokenAtom);
  const [error, setError] = useState('');
  // 認可コードは一度しか使えないため、二重に送信しない
  const isStarted = useRef(false);

  useEffect(() => {
    if (!token || isStarted.current) return;
    isStarted.current = true;

    const state = q.get('state');
    const savedState = sessionStorage.getItem(DISCORD_AUTH_STATE_STORAGE_KEY);
    sessionStorage.removeItem(DISCORD_AUTH_STATE_STORAGE_KEY);

    // 自分が開始した連携でなければ中断する（第三者の Discord アカウントとの連携を防ぐ）
    if (!state || state !== savedState) {
      setError('連携のセッションが一致しません。設定画面からもう一度お試しください。');
      return;
    }

    const code = q.get('code');
    if (!code) {
      setError(q.get('error') === 'access_denied' ? '連携をキャンセルしました。' : 'Discordでの認証に失敗しました。');
      return;
    }

    api.linkDiscord(code)
      .then(() => navigate('/settings', { replace: true }))
      .catch((e) => {
        console.error(e);
        setError(e instanceof Error ? e.message : `${e}`);
      });
  }, [api, navigate, q, token]);

  return (
    <Container className="lu-my-6">
      {error ? (
        <>
          <h1>Discordと連携できませんでした</h1>
          <Card>
            <Card.Text>{error}</Card.Text>
            <Button as={Link} to="/settings">設定に戻る</Button>
          </Card>
        </>
      ) : (
        <>
          <h1>Discordと連携しています</h1>
          <p>ブラウザを閉じずに、そのままお待ちください。</p>
          <Spinner />
        </>
      )}
    </Container>
  );
};

export default DiscordAuthPage;
