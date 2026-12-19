import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { EditorScreen } from '../../features/editor/EditorScreen';

export default function EditorRoute() {
  const { notebookId } = useLocalSearchParams<{ notebookId: string }>();
  const resolvedId = Array.isArray(notebookId) ? notebookId[0] ?? '' : notebookId ?? '';
  return <EditorScreen notebookId={resolvedId} />;
}
