import { css } from '@linaria/core';
import { useState } from 'react';
import { ErrorCode, useDropzone } from 'react-dropzone';

import { Alert } from '@/components/ui/Alert';

const MAX_FILE_SIZE = 200 * 1024;

const uploadAreaStyle = css`
  padding: 16px;
  border-radius: 8px;
  border: 2px dashed var(--border);
  cursor: pointer;

  &[data-active] {
    border-color: var(--primary);
  }
`;

const uploaderErrorMessageMap: Record<string, string> = {
  [ErrorCode.FileTooLarge]: 'ファイルサイズは200KB以下である必要があります。',
  [ErrorCode.FileInvalidType]: 'ファイル形式が正しくありません。',
};

export type EmojiImageDropzoneProps = {
  onSelect: (file: File) => void;
  /** ドロップエリアに表示する文章 */
  children: React.ReactNode;
};

/**
 * 絵文字の画像を選ぶドロップエリア。
 */
export const EmojiImageDropzone: React.FC<EmojiImageDropzoneProps> = ({ onSelect, children }) => {
  const [errors, setErrors] = useState<string[]>([]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    multiple: false,
    maxSize: MAX_FILE_SIZE,
    accept: {
      'image/png': ['.png'],
      'image/gif': ['.gif'],
      'image/vnd.mozilla.apng': ['.apng', '.png'],
    },
    onDropAccepted: (files) => {
      if (!files || files.length === 0) return;
      setErrors([]);
      onSelect(files[0]);
    },
    onDropRejected: (fileRejections) => {
      setErrors(fileRejections[0].errors.map(e => uploaderErrorMessageMap[e.code] ?? e.message));
    },
  });

  return (
    <>
      {errors.map(e => (
        <Alert className="lu-mb-4" variant="danger" icon="bi-exclamation-triangle-fill" key={'error-' + e}>
          {e}
        </Alert>
      ))}
      <div className={uploadAreaStyle} data-active={isDragActive ? '' : undefined} {...getRootProps()}>
        <input {...getInputProps()} />
        {isDragActive ? <span>そう、その調子！<br/>さあ、その画像をこちらへ…！</span> : <span>{children}</span>}
      </div>
    </>
  );
};
