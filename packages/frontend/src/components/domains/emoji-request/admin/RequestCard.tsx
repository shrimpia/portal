import { useAtom } from 'jotai';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import type { EmojiRequest } from '@/types/emoji-request';

import { AutoCollapse } from '@/components/common/AutoCollapse';
import { MfmView } from '@/components/common/MfmView';
import { UserLinkView } from '@/components/common/UserLinkView';
import { ApproveDialog } from '@/components/domains/emoji-request/admin/ApproveDialog';
import { RejectDialog } from '@/components/domains/emoji-request/admin/RejectDialog';
import { EmojiPreview } from '@/components/domains/emoji-request/EmojiPreview';
import { parseComment } from '@/components/domains/emoji-request/ParsedCommentView';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { Stack } from '@/components/ui/Stack';
import { getImageSize } from '@/services/get-image-size';
import { adminPendingEmojiRequestsAtom } from '@/states/emoji-request';

export type RequestCardProps = {
    request: EmojiRequest;
    details?: boolean;
};

export const RequestCard: React.FC<RequestCardProps> = ({ request: r, details }) => {
  const [type, setType] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState<string | null>(null);
  const [fileSizeInKB, setFileSizeInKB] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'approve' | 'reject' | null>(null);

  const [{refetch}] = useAtom(adminPendingEmojiRequestsAtom);
  const navigate = useNavigate();

  const comment = useMemo(() => parseComment(r.comment), [r.comment]);
  const staffComment = useMemo(() => r.staffComment?.trim(), [r.staffComment]);

  const noText = useMemo(() => <span className="lu-text-dimmed">未記入</span>, []);

  const closeDialog = useCallback(() => setDialog(null), []);

  const onProcessed = async () => {
    await refetch();
    if (details) {
      navigate('/admin/emoji-requests');
    }
  };

  useEffect(() => {
    setType(null);
    setImageSize(null);
    setFileSizeInKB(null);
    if (!details) {
      return;
    }
    fetch(r.url).then(res => res.blob()).then(blob => {
      setType(blob.type);
      setFileSizeInKB((blob.size / 1024).toPrecision(4));
      getImageSize(blob).then(({ width, height }) => {
        setImageSize(`${width} × ${height} [px]`);
      });
    });
  }, [r.url, details]);

  return (
    <Card>
      <Card.Title>:{r.name}:</Card.Title>
      <Stack gap={4}>
        <EmojiPreview src={r.url} />
        <div>
          {!details ? (
            <Stack gap={4}>
              <div>
                <h6>申請者</h6>
                <UserLinkView username={r.username} />
              </div>
              <div>
                <h6>コメント</h6>
                {r.comment.trim() ? (
                  <AutoCollapse>
                    <blockquote className="lu-m-0"><MfmView>{r.comment}</MfmView></blockquote>
                  </AutoCollapse>
                ) : (
                  <div className="lu-text-dimmed">なし</div>
                )}
              </div>
            </Stack>
          ) : (
            <table style={{ width: 'auto', marginBottom: 0 }}>
              <tbody>
                <>
                  <tr>
                    <th><i className="bi bi-card-image" /> ファイル形式</th>
                    <td>{type != null ? (type || <span className="lu-text-dimmed">取得できませんでした。</span>) : <Spinner size="sm" />}</td>
                  </tr>
                  <tr>
                    <th><i className="bi bi-pie-chart-fill" /> ファイルサイズ</th>
                    <td>{fileSizeInKB != null ? `${fileSizeInKB} KB` : <Spinner size="sm" />}</td>
                  </tr>
                  <tr>
                    <th><i className="bi bi-aspect-ratio-fill" /> 画像の大きさ</th>
                    <td>{imageSize != null ? imageSize : <Spinner size="sm" />}</td>
                  </tr>
                </>
                <tr>
                  <th><i className="bi bi-person-circle" /> 申請者</th>
                  <td>{<UserLinkView username={r.username} />}</td>
                </tr>
                {comment && (
                  <>
                    {comment.fontName && (
                      <tr>
                        <th><i className="bi bi-fonts" /> 使用フォント</th>
                        <td>{comment.fontName || noText}</td>
                      </tr>
                    )}
                    {comment.fontSource && (
                      <tr>
                        <th><i className="bi bi-link-45deg" /> フォント入手元</th>
                        <td>{comment.fontSource || noText}</td>
                      </tr>
                    )}
                    {comment.kana && (
                      <tr>
                        <th><i className="bi bi-type" /> ふりがな</th>
                        <td>{comment.kana || noText}</td>
                      </tr>
                    )}
                    <tr>
                      <th><i className="bi bi-chat-left-heart-fill" /> コメント</th>
                      <td>{comment.description ? <MfmView>{comment.description}</MfmView> : noText}</td>
                    </tr>
                  </>
                )}
                {r.status !== 'pending' && (
                  <>
                    <tr>
                      <th><i className="bi bi-eye-fill" /> 作業スタッフ</th>
                      <td>{<UserLinkView username={r.processerName} />}</td>
                    </tr>
                    <tr>
                      <th><i className="bi bi-chat-right-heart-fill" /> スタッフからのコメント</th>
                      <td>{staffComment ? <MfmView>{staffComment}</MfmView> : noText}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          )}
        </div>
        {!details && (
          <div>
            <Link to={`/admin/emoji-requests/${r.id}`}>
              詳細を見る
            </Link>
          </div>
        )}
        
        {r.status === 'pending' && (
          <>
            <Stack direction="horizontal" gap={4}>
              <Button variant="primary" onClick={() => setDialog('approve')}><i className="bi bi-check2" /> 承認</Button>
              <Button onClick={() => setDialog('reject')}><i className="bi bi-x-lg" /> 却下</Button>
            </Stack>
            {/* 詳細ページで別の申請に移っても、入力内容を引き継がないよう key を付ける */}
            <ApproveDialog key={`approve-${r.id}`} request={r} open={dialog === 'approve'} onClose={closeDialog} onApproved={onProcessed} />
            <RejectDialog key={`reject-${r.id}`} request={r} open={dialog === 'reject'} onClose={closeDialog} onRejected={onProcessed} />
          </>
        )}
      </Stack>
    </Card>
  );
};
