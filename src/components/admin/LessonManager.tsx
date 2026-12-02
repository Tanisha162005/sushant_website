'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Plus, Trash2, GripVertical, ChevronUp, ChevronDown, RefreshCw, Video, Check, AlertCircle, X, Loader2 } from 'lucide-react';
import { uploadFileToR2, verifyExistingR2Object } from '@/lib/client-r2-upload';

interface LessonData {
  id: string;
  courseId: string;
  title: string;
  description: string | null;
  videoKey: string;
  duration: number | null;
  fileSize: number | null;
  displayOrder: number;
}

interface LessonManagerProps {
  courseId: string;
  courseSlug: string;
}

function formatDuration(seconds: number | null): string {
  if (!seconds) return '—';
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  if (min >= 60) {
    const hr = Math.floor(min / 60);
    const remainMin = min % 60;
    return `${hr}h ${remainMin}m`;
  }
  return sec > 0 ? `${min}m ${sec}s` : `${min} min`;
}

function formatSize(bytes: number | null): string {
  if (!bytes) return '—';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

export function LessonManager({ courseId, courseSlug }: LessonManagerProps) {
  const [lessons, setLessons] = useState<LessonData[]>([]);
  const [loading, setLoading] = useState(true);
  const [addingLesson, setAddingLesson] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newDuration, setNewDuration] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Edit lesson state
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [editLessonTitle, setEditLessonTitle] = useState('');

  // Upload state per-lesson
  const [uploadingLessonId, setUploadingLessonId] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [manualVideoKey, setManualVideoKey] = useState('');
  const abortUploadRef = useRef<(() => void) | null>(null);

  // Drag state
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const fetchLessons = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/courses/${courseId}/lessons`);
      const data = await res.json();
      if (data.success) setLessons(data.data);
    } catch { /* ignore */ }
    setLoading(false);
  }, [courseId]);

  useEffect(() => { fetchLessons(); }, [fetchLessons]);

  // Upload video to R2 via parallel multipart / presigned URL
  const uploadVideo = async (file: File, lessonId: string, isReplace: boolean = false) => {
    setUploadingLessonId(lessonId);
    setUploadProgress(0);
    setUploadError(null);

    try {
      const result = await uploadFileToR2({
        file,
        courseSlug,
        assetType: 'video',
        onProgress: setUploadProgress,
        registerAbort: (abortFn) => {
          abortUploadRef.current = abortFn;
        },
      });
      abortUploadRef.current = null;

      // Update lesson with new videoKey
      if (isReplace) {
        const res = await fetch(`/api/admin/courses/${courseId}/lessons/${lessonId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ videoKey: result.objectKey, fileSize: result.size }),
        });
        if (res.ok) fetchLessons();
      }

      setUploadingLessonId(null);
      setUploadProgress(100);
      return result.objectKey;
    } catch (err) {
      abortUploadRef.current = null;
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingLessonId(null);
    }
  };

  const handleSaveEdit = async (lessonId: string) => {
    if (!editLessonTitle.trim()) return;
    try {
      const res = await fetch(`/api/admin/courses/${courseId}/lessons/${lessonId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: editLessonTitle }),
      });
      if (res.ok) {
        setEditingLessonId(null);
        fetchLessons();
      }
    } catch (err) {
      console.error('Failed to update lesson', err);
    }
  };

  // Add a new lesson (by uploading a file OR linking an existing R2 object key)
  const createLessonRecord = async (videoKey: string, fileSize: number) => {
    const durationSec = newDuration ? Math.round(parseFloat(newDuration) * 60) : null;
    const res = await fetch(`/api/admin/courses/${courseId}/lessons`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: newTitle.trim(),
        description: newDescription.trim() || null,
        videoKey,
        duration: durationSec,
        fileSize,
      }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.message || 'Failed to save lesson');
    }
    setNewTitle('');
    setNewDescription('');
    setNewDuration('');
    setManualVideoKey('');
    await fetchLessons();
  };

  const handleAddLesson = async (file: File) => {
    if (!newTitle.trim()) return;
    setAddingLesson(true);
    setUploadError(null);

    try {
      const tempId = 'new-lesson';
      setUploadingLessonId(tempId);
      setUploadProgress(0);

      const result = await uploadFileToR2({
        file,
        courseSlug,
        assetType: 'video',
        onProgress: setUploadProgress,
        registerAbort: (abortFn) => {
          abortUploadRef.current = abortFn;
        },
      });
      abortUploadRef.current = null;
      setUploadingLessonId(null);

      await createLessonRecord(result.objectKey, result.size);
    } catch (err) {
      abortUploadRef.current = null;
      setUploadingLessonId(null);
      const msg = err instanceof Error ? err.message : 'Failed to add lesson';
      setUploadError(msg);
    }

    setAddingLesson(false);
  };

  const handleAddLessonFromR2Key = async () => {
    if (!newTitle.trim()) {
      setUploadError('Lesson title is required');
      return;
    }
    if (!manualVideoKey.trim()) {
      setUploadError('Please enter a Cloudflare R2 object key');
      return;
    }
    setAddingLesson(true);
    setUploadError(null);
    try {
      const result = await verifyExistingR2Object(manualVideoKey, 'video');
      await createLessonRecord(result.objectKey, result.size);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to link R2 object key');
    }
    setAddingLesson(false);
  };

  // Delete lesson
  const handleDelete = async (lessonId: string) => {
    setDeletingId(lessonId);
    try {
      await fetch(`/api/admin/courses/${courseId}/lessons/${lessonId}`, { method: 'DELETE' });
      await fetchLessons();
    } catch { /* ignore */ }
    setDeletingId(null);
  };

  // Move up/down
  const handleMove = async (index: number, direction: 'up' | 'down') => {
    const newLessons = [...lessons];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= newLessons.length) return;
    [newLessons[index], newLessons[targetIdx]] = [newLessons[targetIdx], newLessons[index]];
    setLessons(newLessons);
    await fetch(`/api/admin/courses/${courseId}/lessons/reorder`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds: newLessons.map(l => l.id) }),
    });
  };

  // Drag & drop reorder
  const handleDragEnd = async () => {
    if (dragIndex === null || dragOverIndex === null || dragIndex === dragOverIndex) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    const newLessons = [...lessons];
    const [dragged] = newLessons.splice(dragIndex, 1);
    newLessons.splice(dragOverIndex, 0, dragged);
    setLessons(newLessons);
    setDragIndex(null);
    setDragOverIndex(null);
    await fetch(`/api/admin/courses/${courseId}/lessons/reorder`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedIds: newLessons.map(l => l.id) }),
    });
  };

  // Replace video
  const handleReplaceVideo = (lessonId: string) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'video/mp4,video/webm';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        await uploadVideo(file, lessonId, true);
        await fetchLessons();
      } catch { /* error is set in state */ }
    };
    input.click();
  };

  const cardStyle: React.CSSProperties = {
    background: 'rgba(255,255,255,0.03)',
    border: '1px solid rgba(255,255,255,0.06)',
    borderRadius: '12px',
    padding: '1rem',
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    transition: 'all 0.2s ease',
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '0.625rem 0.875rem',
    background: 'rgba(255,255,255,0.04)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: '8px',
    color: '#eef0f6',
    fontSize: '0.8125rem',
    outline: 'none',
    fontFamily: "'Poppins', sans-serif",
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Summary
  const totalDuration = lessons.reduce((sum, l) => sum + (l.duration || 0), 0);
  const totalSize = lessons.reduce((sum, l) => sum + (l.fileSize || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Header + Summary */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <h4 style={{ fontSize: '0.9375rem', fontWeight: 700, color: '#eef0f6', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Video style={{ width: 18, height: 18, color: '#EC4899' }} />
            Course Lessons ({lessons.length})
          </h4>
          {lessons.length > 0 && (
            <p style={{ fontSize: '0.75rem', color: '#6b5e88', marginTop: '0.25rem' }}>
              Total: {formatDuration(totalDuration)} · {formatSize(totalSize)}
            </p>
          )}
        </div>
      </div>

      {/* Lesson List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '2rem', color: '#6b5e88' }}>
          <Loader2 style={{ width: 20, height: 20, animation: 'spin 0.8s linear infinite', margin: '0 auto' }} />
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {lessons.map((lesson, index) => (
            <div
              key={lesson.id}
              draggable
              onDragStart={() => setDragIndex(index)}
              onDragOver={(e) => { e.preventDefault(); setDragOverIndex(index); }}
              onDragEnd={handleDragEnd}
              style={{
                ...cardStyle,
                borderColor: dragOverIndex === index ? 'rgba(168,85,247,0.5)' : 'rgba(255,255,255,0.06)',
                opacity: dragIndex === index ? 0.5 : 1,
              }}
            >
              {/* Drag handle */}
              <div style={{ cursor: 'grab', color: '#6b5e88', flexShrink: 0 }}>
                <GripVertical style={{ width: 16, height: 16 }} />
              </div>

              {/* Lesson number */}
              <div style={{
                width: '28px', height: '28px', borderRadius: '8px',
                background: 'rgba(168,85,247,0.12)', border: '1px solid rgba(168,85,247,0.2)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '0.75rem', fontWeight: 700, color: '#D8B4FE', flexShrink: 0,
              }}>
                {String(index + 1).padStart(2, '0')}
              </div>

              {/* Info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                {editingLessonId === lesson.id ? (
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <input
                      value={editLessonTitle}
                      onChange={(e) => setEditLessonTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveEdit(lesson.id);
                        if (e.key === 'Escape') setEditingLessonId(null);
                      }}
                      autoFocus
                      style={{
                        background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(168,85,247,0.4)',
                        color: '#fff', padding: '2px 6px', borderRadius: '4px', fontSize: '0.8125rem',
                        width: '100%', outline: 'none'
                      }}
                    />
                    <button onClick={() => handleSaveEdit(lesson.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#4ADE80' }}>
                      <Check style={{ width: 14, height: 14 }} />
                    </button>
                    <button onClick={() => setEditingLessonId(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#F87171' }}>
                      <X style={{ width: 14, height: 14 }} />
                    </button>
                  </div>
                ) : (
                  <p 
                    onDoubleClick={() => {
                      setEditingLessonId(lesson.id);
                      setEditLessonTitle(lesson.title);
                    }}
                    style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#eef0f6', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', cursor: 'text' }}
                    title="Double-click to edit title"
                  >
                    {lesson.title}
                  </p>
                )}
                <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.125rem', fontSize: '0.6875rem', color: '#6b5e88' }}>
                  <span>{formatDuration(lesson.duration)}</span>
                  <span>{formatSize(lesson.fileSize)}</span>
                </div>
              </div>

              {/* Upload progress for this lesson */}
              {uploadingLessonId === lesson.id && (
                <div style={{ width: '80px', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', overflow: 'hidden' }}>
                  <div style={{ width: `${uploadProgress}%`, height: '100%', background: '#A855F7', transition: 'width 0.2s ease' }} />
                </div>
              )}

              {/* Actions */}
              <div style={{ display: 'flex', gap: '0.25rem', flexShrink: 0 }}>
                <button onClick={() => handleMove(index, 'up')} disabled={index === 0}
                  title="Move up"
                  style={{ width: '26px', height: '26px', borderRadius: '6px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: index === 0 ? 'default' : 'pointer', opacity: index === 0 ? 0.3 : 1 }}>
                  <ChevronUp style={{ width: 12, height: 12, color: '#a89ec8' }} />
                </button>
                <button onClick={() => handleMove(index, 'down')} disabled={index === lessons.length - 1}
                  title="Move down"
                  style={{ width: '26px', height: '26px', borderRadius: '6px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: index === lessons.length - 1 ? 'default' : 'pointer', opacity: index === lessons.length - 1 ? 0.3 : 1 }}>
                  <ChevronDown style={{ width: 12, height: 12, color: '#a89ec8' }} />
                </button>
                <button onClick={() => handleReplaceVideo(lesson.id)}
                  title="Replace video"
                  style={{ width: '26px', height: '26px', borderRadius: '6px', background: 'rgba(168,85,247,0.08)', border: '1px solid rgba(168,85,247,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                  <RefreshCw style={{ width: 12, height: 12, color: '#A855F7' }} />
                </button>
                <button onClick={() => handleDelete(lesson.id)} disabled={deletingId === lesson.id}
                  title="Delete lesson"
                  style={{ width: '26px', height: '26px', borderRadius: '6px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                  {deletingId === lesson.id
                    ? <Loader2 style={{ width: 12, height: 12, color: '#ef4444', animation: 'spin 0.8s linear infinite' }} />
                    : <Trash2 style={{ width: 12, height: 12, color: '#ef4444' }} />
                  }
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload Error */}
      {uploadError && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 0.75rem', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.15)', borderRadius: '8px' }}>
          <AlertCircle style={{ width: 14, height: 14, color: '#f87171', flexShrink: 0 }} />
          <p style={{ fontSize: '0.75rem', color: '#f87171', flex: 1 }}>{uploadError}</p>
          <button onClick={() => setUploadError(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
            <X style={{ width: 12, height: 12, color: '#f87171' }} />
          </button>
        </div>
      )}

      {/* New upload progress */}
      {uploadingLessonId === 'new-lesson' && (
        <div style={{ padding: '0.75rem', background: 'rgba(168,85,247,0.06)', border: '1px solid rgba(168,85,247,0.15)', borderRadius: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#D8B4FE', marginBottom: '0.375rem' }}>
            <span>Uploading lesson video to R2...</span>
            <span>{uploadProgress}%</span>
          </div>
          <div style={{ height: '5px', background: 'rgba(255,255,255,0.1)', borderRadius: '3px', overflow: 'hidden' }}>
            <div style={{ width: `${uploadProgress}%`, height: '100%', background: 'linear-gradient(90deg, #A855F7, #EC4899)', transition: 'width 0.2s ease' }} />
          </div>
        </div>
      )}

      {/* Add Lesson Form */}
      <div style={{
        background: 'rgba(255,255,255,0.02)',
        border: '1px dashed rgba(168,85,247,0.2)',
        borderRadius: '12px',
        padding: '1rem',
      }}>
        <p style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#a89ec8', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
          <Plus style={{ width: 14, height: 14 }} /> Add New Lesson
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '0.5rem' }}>
          <input
            placeholder="Lesson Title *"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            style={inputStyle}
          />
          <input
            placeholder="Duration (minutes)"
            type="number"
            min="0"
            step="0.5"
            value={newDuration}
            onChange={(e) => setNewDuration(e.target.value)}
            style={inputStyle}
          />
        </div>

        <input
          placeholder="Lesson Description (optional)"
          value={newDescription}
          onChange={(e) => setNewDescription(e.target.value)}
          style={{ ...inputStyle, marginBottom: '0.5rem' }}
        />

        <input
          ref={fileInputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.mkv"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleAddLesson(file);
            e.target.value = '';
          }}
        />

        <button
          onClick={() => {
            if (!newTitle.trim()) {
              setUploadError('Lesson title is required');
              return;
            }
            fileInputRef.current?.click();
          }}
          disabled={addingLesson || uploadingLessonId === 'new-lesson'}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem',
            width: '100%', padding: '0.625rem',
            background: addingLesson ? 'rgba(168,85,247,0.1)' : 'linear-gradient(135deg, #A855F7, #7C3AED)',
            border: 'none', borderRadius: '8px', color: '#fff', fontSize: '0.8125rem', fontWeight: 600,
            cursor: addingLesson ? 'not-allowed' : 'pointer', opacity: addingLesson ? 0.7 : 1,
            fontFamily: "'Poppins', sans-serif",
          }}
        >
          {addingLesson ? (
            <><Loader2 style={{ width: 14, height: 14, animation: 'spin 0.8s linear infinite' }} /> Adding Lesson...</>
          ) : (
            <><Plus style={{ width: 14, height: 14 }} /> Select Video & Add Lesson (6x Parallel Upload)</>
          )}
        </button>

        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
          <input
            placeholder="Or paste Cloudflare R2 Object Key (e.g. courses/.../lesson.mp4)"
            value={manualVideoKey}
            onChange={(e) => setManualVideoKey(e.target.value)}
            style={{ ...inputStyle, flex: 1 }}
          />
          <button
            type="button"
            disabled={addingLesson || !manualVideoKey.trim()}
            onClick={handleAddLessonFromR2Key}
            style={{
              padding: '0.5rem 0.875rem', borderRadius: '8px', border: 'none',
              background: 'rgba(168,85,247,0.2)', color: '#D8B4FE',
              fontSize: '0.75rem', fontWeight: 700, cursor: addingLesson ? 'not-allowed' : 'pointer',
              opacity: addingLesson || !manualVideoKey.trim() ? 0.55 : 1, whiteSpace: 'nowrap',
            }}
          >
            Link R2 Key
          </button>
        </div>
      </div>
    </div>
  );
}
