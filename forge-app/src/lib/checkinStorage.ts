import AsyncStorage from "@react-native-async-storage/async-storage";

const PREFIX = "forge:checkin:";

/** Save a local photo path keyed by the server checkin date (YYYY-MM-DD). */
export async function saveCheckinPhoto(date: string, path: string): Promise<void> {
  await AsyncStorage.setItem(PREFIX + date, path);
}

/** Retrieve the local photo path for a given checkin date. */
export async function getCheckinPhoto(date: string): Promise<string | null> {
  return AsyncStorage.getItem(PREFIX + date);
}
