import { useCallback, useEffect, useState } from "react";
import { apiGet } from "../api";
import { notifyError } from "./notify";

/**
 * Loads a list from the backend: GET path?params and returns response[listKey].
 * - re-fetches when path/params change, or when reload() is called
 * - ignores responses that arrive after the component changed/unmounted
 * - a null/missing list becomes [] (the backend omits empty lists)
 * - errors are shown as a toast and leave an empty list
 * Pass path = null to skip loading (e.g. while required context is missing).
 */
const useApiList = (path, params, listKey) => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(Boolean(path));
  const [version, setVersion] = useState(0);
  const paramsKey = JSON.stringify(params || {});

  useEffect(() => {
    if (!path) {
      setItems([]);
      setLoading(false);
      return undefined;
    }
    let active = true;
    setLoading(true);
    apiGet(path, JSON.parse(paramsKey))
      .then((res) => {
        if (active) setItems(Array.isArray(res[listKey]) ? res[listKey] : []);
      })
      .catch((error) => {
        if (!active) return;
        setItems([]);
        notifyError(error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [path, paramsKey, listKey, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  return { items, loading, reload };
};

export default useApiList;
