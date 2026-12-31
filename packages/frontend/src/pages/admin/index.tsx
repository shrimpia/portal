import { useAtom } from 'jotai';

import { LinkCard } from '@/components/common/LinkCard';
import { AdminContainer } from '@/components/domains/admin/AdminContainer';
import { Stack } from '@/components/ui/Stack';
import { userAtom } from '@/states/user';

const IndexPage = () => {
  const [{data: user}] = useAtom(userAtom);
  return user ? (
    <AdminContainer mode="staff">
      <h1 className="lu-mb-12">Staff Portal</h1>
      <Stack gap={4}>
        <LinkCard
          title="絵文字申請の管理"
          to="/admin/emoji-requests"
          icon="bi bi-magic">
          処理待ちの絵文字申請を一覧表示します。<br/>
        </LinkCard>
        <LinkCard
          title="アバターデコ申請の管理"
          to="/admin/avatar-decoration-requests"
          icon="bi bi-stars">
          処理待ちのアバターデコレーション申請を一覧表示します。<br/>
        </LinkCard>
        <LinkCard
          title="ヒントの管理"
          to="/admin/hints"
          icon="bi bi-lightbulb">
          ヒントの追加・編集・削除を行います。<br/>
        </LinkCard>
        <LinkCard
          title="アンケート回答の管理"
          to="/admin/surveys"
          icon="bi bi-check-square">
          アンケートの回答を一覧表示します。<br/>
        </LinkCard>
        {user.isEmperor && (
          <LinkCard
            title="Discord連携の管理"
            to="/admin/discord-accounts"
            icon="bi bi-discord">
            Discordアカウントとの連携を検索・解除します。<br/>
          </LinkCard>
        )}
        {user.isEmperor && (
          <LinkCard
            title="デバッグ"
            to="/admin/debug"
            icon="bi bi-tools">
            デバッグAPI<br/>
          </LinkCard>
        )}
      </Stack>
    </AdminContainer>
  ) : null;
};

export default IndexPage;
