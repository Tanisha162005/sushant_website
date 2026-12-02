'use client';

import React, { useState, useRef } from 'react';
import { Upload, FileArchive, FileText, Video as VideoIcon, Image as ImageIcon, X, RefreshCw, Check, AlertCircle, Link2 } from 'lucide-react';
import { uploadFileToR2, verifyExistingR2Object } from '@/lib/client-r2-upload';

interface R2FileUploadProps {
  label: string;
  accept: string;
  maxSizeMB: number;
  assetType: 'thumbnail' | 'pdf' | 'zip' | 'video';
  courseSlug?: string;
  onUploadSuccess: (data: { objectKey: string; filename: string; mimeType: string; size: number }) => void;
  onUploadError?: (error: string) => void;
}

export function R2FileUpload({
  label,
  accept,
  maxSizeMB,
  assetType,
  courseSlug = 'foundation-course',
  onUploadSuccess,
  onUploadError,
}: R2FileUploadProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number>(0);
  const [uploading, setUploading] = useState<boolean>(false);
  const [success, setSuccess] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<boolean>(false);
  const [showKeyInput, setShowKeyInput] = useState<boolean>(false);
  const [manualKey, setManualKey] = useState<string>('');
  const [linkingKey, setLinkingKey] = useState<boolean>(false);
  const [linkedKeyName, setLinkedKeyName] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortUploadRef = useRef<(() => void) | null>(null);

  const resetState = () => {
    setSelectedFile(null);
    setProgress(0);
    setUploading(false);
    setSuccess(false);
    setError(null);
    setPreviewUrl(null);
    setLinkedKeyName(null);
    if (abortUploadRef.current) {
      abortUploadRef.current();
      abortUploadRef.current = null;
    }
  };

  const handleLinkR2Key = async () => {
    if (!manualKey.trim()) return;
    setLinkingKey(true);
    setError(null);
    try {
      const result = await verifyExistingR2Object(manualKey, assetType);
      setSuccess(true);
      setProgress(100);
      setLinkedKeyName(result.objectKey);
      setShowKeyInput(false);
      onUploadSuccess(result);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Failed to verify R2 object key';
      setError(errMsg);
      if (onUploadError) onUploadError(errMsg);
    } finally {
      setLinkingKey(false);
    }
  };

  const handleFileSelect = (file: File) => {
    resetState();

    if (file.size > maxSizeMB * 1024 * 1024) {
      const err = `File size (${(file.size / (1024 * 1024 * 1024)).toFixed(2)} GB) exceeds maximum allowed (${maxSizeMB / 1024} GB)`;
      setError(err);
      if (onUploadError) onUploadError(err);
      return;
    }

    setSelectedFile(file);

    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => setPreviewUrl(e.target?.result as string);
      reader.readAsDataURL(file);
    }

    startUpload(file);
  };

  const startUpload = async (file: File) => {
    setUploading(true);
    setError(null);
    setProgress(0);

    try {
      const result = await uploadFileToR2({
        file,
        courseSlug,
        assetType,
        confirmMetadata: true,
        onProgress: setProgress,
        registerAbort: (abortFn) => {
          abortUploadRef.current = abortFn;
        },
      });
      abortUploadRef.current = null;
      setUploading(false);
      setSuccess(true);
      setProgress(100);
      onUploadSuccess(result);
    } catch (err: unknown) {
      abortUploadRef.current = null;
      setUploading(false);
      const errMsg = err instanceof Error ? err.message : 'Upload failed';
      if (errMsg !== 'Upload cancelled') {
        setError(errMsg);
        if (onUploadError) onUploadError(errMsg);
      }
    }
  };

  const renderIcon = () => {
    if (assetType === 'thumbnail') return <ImageIcon style={{ width: 28, height: 28, color: '#A855F7' }} />;
    if (assetType === 'pdf') return <FileText style={{ width: 28, height: 28, color: '#38BDF8' }} />;
    if (assetType === 'zip') return <FileArchive style={{ width: 28, height: 28, color: '#F59E0B' }} />;
    return <VideoIcon style={{ width: 28, height: 28, color: '#EC4899' }} />;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <label style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#a89ec8' }}>
        {label} <span style={{ fontSize: '0.75rem', color: '#6b5e88' }}>(Max {maxSizeMB >= 1000 ? `${(maxSizeMB / 1000).toFixed(0)} GB` : `${maxSizeMB} MB`})</span>
      </label>

      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0]);
        }}
        onClick={() => !uploading && fileInputRef.current?.click()}
        style={{
          border: `2px dashed ${dragOver ? '#A855F7' : success ? 'rgba(74,222,128,0.4)' : error ? 'rgba(239,68,68,0.4)' : 'rgba(168,85,247,0.2)'}`,
          borderRadius: '12px',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: uploading ? 'default' : 'pointer',
          background: dragOver ? 'rgba(168,85,247,0.08)' : success ? 'rgba(74,222,128,0.03)' : error ? 'rgba(239,68,68,0.03)' : 'rgba(255,255,255,0.02)',
          transition: 'all 0.3s ease',
          position: 'relative',
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={accept}
          style={{ display: 'none' }}
          onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
        />

        {previewUrl ? (
          <img src={previewUrl} alt="Preview" style={{ maxHeight: '80px', borderRadius: '8px', objectFit: 'cover', marginBottom: '0.5rem' }} />
        ) : (
          <div style={{ marginBottom: '0.5rem' }}>{renderIcon()}</div>
        )}

        {selectedFile ? (
          <div style={{ textAlign: 'center', width: '100%' }}>
            <p style={{ fontSize: '0.8125rem', fontWeight: 600, color: success ? '#4ade80' : error ? '#f87171' : '#eef0f6' }}>
              {selectedFile.name} ({(selectedFile.size / (1024 * 1024 * (selectedFile.size > 1024*1024*1024 ? 1024 : 1))).toFixed(1)} {selectedFile.size > 1024*1024*1024 ? 'GB' : 'MB'})
            </p>

            {uploading && (
              <div style={{ marginTop: '0.75rem', width: '100%' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#D8B4FE', marginBottom: '0.25rem' }}>
                  <span>{selectedFile.size > 25 * 1024 * 1024 ? 'Parallel Multipart Uploading to R2 (6x)...' : 'Uploading directly to Cloudflare R2...'}</span>
                  <span>{progress}%</span>
                </div>
                <div style={{ height: '6px', background: 'rgba(255,255,255,0.1)', borderRadius: '3px', overflow: 'hidden' }}>
                  <div style={{ width: `${progress}%`, height: '100%', background: 'linear-gradient(90deg, #A855F7, #4ADE80)', transition: 'width 0.2s ease' }} />
                </div>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); resetState(); }}
                  style={{ marginTop: '0.5rem', background: 'none', border: 'none', color: '#ef4444', fontSize: '0.75rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                >
                  <X style={{ width: 12, height: 12 }} /> Cancel Upload
                </button>
              </div>
            )}

            {success && (
              <p style={{ fontSize: '0.75rem', color: '#4ade80', marginTop: '0.25rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}>
                <Check style={{ width: 14, height: 14 }} /> Uploaded securely to R2
              </p>
            )}

            {error && (
              <div style={{ marginTop: '0.5rem' }}>
                <p style={{ fontSize: '0.75rem', color: '#f87171', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}>
                  <AlertCircle style={{ width: 14, height: 14 }} /> {error}
                </p>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); startUpload(selectedFile); }}
                  style={{ marginTop: '0.25rem', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)', color: '#f87171', padding: '2px 8px', borderRadius: '4px', fontSize: '0.75rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                >
                  <RefreshCw style={{ width: 12, height: 12 }} /> Retry
                </button>
              </div>
            )}
          </div>
        ) : linkedKeyName ? (
          <div style={{ textAlign: 'center', width: '100%' }}>
            <p style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#4ade80', wordBreak: 'break-all' }}>
              {linkedKeyName}
            </p>
            <p style={{ fontSize: '0.75rem', color: '#4ade80', marginTop: '0.25rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}>
              <Check style={{ width: 14, height: 14 }} /> Linked from Cloudflare R2
            </p>
          </div>
        ) : (
          <div style={{ textAlign: 'center' }}>
            <p style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#a89ec8' }}>
              Drag & Drop file or <span style={{ color: '#A855F7', textDecoration: 'underline' }}>Browse</span>
            </p>
            <p style={{ fontSize: '0.75rem', color: '#6b5e88', marginTop: '0.25rem' }}>
              Accepted: {accept}
            </p>
          </div>
        )}
      </div>

      {!uploading && !success && (
        <div>
          <button
            type="button"
            onClick={() => setShowKeyInput(!showKeyInput)}
            style={{
              background: 'none', border: 'none', padding: 0, cursor: 'pointer',
              fontSize: '0.72rem', color: '#a89ec8', display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
            }}
          >
            <Link2 style={{ width: 12, height: 12 }} />
            {showKeyInput ? 'Hide R2 Object Key input' : 'Already uploaded on Cloudflare R2? Paste Object Key'}
          </button>

          {showKeyInput && (
            <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.375rem' }}>
              <input
                type="text"
                placeholder="e.g. courses/my-course/file.zip"
                value={manualKey}
                onChange={(e) => setManualKey(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleLinkR2Key();
                  }
                }}
                style={{
                  flex: 1, minWidth: 0, padding: '0.45rem 0.7rem', fontSize: '0.75rem',
                  background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.12)',
                  borderRadius: '8px', color: '#eef0f6', outline: 'none',
                }}
              />
              <button
                type="button"
                disabled={linkingKey || !manualKey.trim()}
                onClick={handleLinkR2Key}
                style={{
                  padding: '0.45rem 0.85rem', borderRadius: '8px', border: 'none',
                  background: 'linear-gradient(135deg, #A855F7, #7C3AED)', color: '#fff',
                  fontSize: '0.75rem', fontWeight: 700, cursor: linkingKey ? 'wait' : 'pointer',
                  opacity: linkingKey || !manualKey.trim() ? 0.6 : 1, whiteSpace: 'nowrap',
                }}
              >
                {linkingKey ? 'Verifying...' : 'Link Key'}
              </button>
            </div>
          )}

          {error && !selectedFile && (
            <p style={{ fontSize: '0.72rem', color: '#f87171', marginTop: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <AlertCircle style={{ width: 12, height: 12 }} /> {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
