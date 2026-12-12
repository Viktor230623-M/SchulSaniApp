import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

import type { ChatGroupItem } from "@/models";
import ApiService from "@/services/ApiService";

export function useChatGroup(groupId: string) {
  const groupIdRef = useRef(groupId);
  groupIdRef.current = groupId;
  const [group, setGroup] = useState<ChatGroupItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [loadedGroupId, setLoadedGroupId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const targetGroupId = groupId;
    setLoading(true);
    setFailed(false);
    try {
      const groups = await ApiService.getChatGroups();
      if (groupIdRef.current === targetGroupId) {
        setGroup(groups.find((item) => item.id === targetGroupId) ?? null);
        setLoadedGroupId(targetGroupId);
      }
    } catch {
      if (groupIdRef.current === targetGroupId) {
        setFailed(true);
        setLoadedGroupId(targetGroupId);
      }
    } finally {
      if (groupIdRef.current === targetGroupId) setLoading(false);
    }
  }, [groupId]);

  useFocusEffect(useCallback(() => {
    void reload();
  }, [reload]));

  return {
    group: loadedGroupId === groupId ? group : null,
    loading: loading || loadedGroupId !== groupId,
    failed: loadedGroupId === groupId && failed,
    reload,
  };
}
