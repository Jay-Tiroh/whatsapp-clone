import UploadBgDark from "@/assets/images/upload-bg-dark.svg";
import UploadBg from "@/assets/images/upload-bg.svg";
import UploadIcon from "@/assets/images/upload-icon.svg";
import UploadRect from "@/assets/images/upload-rect.svg";
import { once, track } from "@/core/analytics";
import { getSessionGeneration } from "@/core/lib/sessionGeneration";
import { useAuthStore } from "@/features/auth";
import { useUpload } from "@/features/media/hooks/useUpload";
import { useSetAvatar } from "@/features/profile/hooks/useProfile";
import ThemedButton from "@/shared/components/ThemedButton";
import ThemedText from "@/shared/components/ThemedText";
import UploadModal from "@/shared/components/UploadModal";
import { getErrorMessage } from "@/shared/utils/errors";
import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, View } from "react-native";
import { withUniwind } from "uniwind";

const StyledMaterialIcons = withUniwind(MaterialIcons);
const StyledFeather = withUniwind(Feather);
const StyledMaterialCommunityIcons = withUniwind(MaterialCommunityIcons);
const StyledUploadIcon = withUniwind(UploadIcon);
const StyledUploadBg = withUniwind(UploadBg);
const StyledUploadBgDark = withUniwind(UploadBgDark);
const StyledImage = withUniwind(Image);

export default function UploadScreen() {
  const router = useRouter();
  const handleBack = () => router.back();
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);

  useEffect(() => {
    const uid = useAuthStore.getState().user?.id;
    if (uid && once(`onboarding_started:${uid}`)) {
      track("onboarding_started", {}, { userId: uid });
    }
  }, []);

  const [modalVisible, setModalVisible] = useState(false);
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { upload, status } = useUpload();
  const { mutateAsync: setAvatar } = useSetAvatar();

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const uploading =
    status === "preparing" ||
    status === "requesting" ||
    status === "uploading" ||
    status === "completing";
  const hasAvatar = Boolean(previewUri || user?.avatarUrl);
  const canProceed = Boolean(user?.profileComplete) || hasAvatar;

  const handleImageSelected = async (uri: string) => {
    // Ownership is captured at the user action and re-checked before writing
    // back into auth state (see R4: profile continuum must not cross sessions).
    const generation = getSessionGeneration();
    setError(null);
    try {
      const media = await upload({ uri, purpose: "profile_avatar" });
      if (!isMountedRef.current || generation !== getSessionGeneration()) {
        return;
      }
      const profile = await setAvatar(
        { mediaId: media.id },
        // Errors are handled below via the thrown rejection.
      );
      if (!isMountedRef.current || generation !== getSessionGeneration()) {
        return;
      }
      setPreviewUri(profile.avatarUrl ?? uri);
      updateUser({
        avatarUrl: profile.avatarUrl,
        profileComplete: profile.profileComplete,
      });
      if (profile.profileComplete && once(`onboarding_completed:${user?.id}`)) {
        track("onboarding_completed", {}, { userId: user?.id ?? null });
      }
    } catch (err) {
      if (!isMountedRef.current || generation !== getSessionGeneration())
        return;
      setError(
        getErrorMessage(err, "Couldn't upload your photo. Please try again."),
      );
    }
  };

  const pushToHome = () => {
    if (uploading) return;
    if (!canProceed) {
      setError("Add a profile photo to finish setting up your account.");
      return;
    }
    router.push("/chats");
  };

  return (
    <View className="p-safe-offset-6 gap-6 flex-1">
      <Pressable
        onPress={handleBack}
        hitSlop={8}
        className="size-10 rounded-xl border-2 border-border flex items-center justify-center"
      >
        <StyledFeather
          name="chevron-left"
          size={24}
          colorClassName="accent-neutral-900 dark:accent-white/90"
        />
      </Pressable>

      <View className="max-w-96 gap-1">
        <ThemedText type="h3" className="text-center">
          Upload a profile picture
        </ThemedText>
      </View>
      <View className="flex-1 items-center pt-30">
        <Pressable onPress={() => setModalVisible(true)} className="relative">
          <View className="size-41 rounded-[100px] flex items-center justify-center relative overflow-hidden">
            <StyledUploadBg className="dark:hidden" />
            <StyledUploadBgDark className="hidden dark:block" />
            <View className="absolute top-12 w-fit h-fit">
              <UploadRect />
              {previewUri ? (
                <StyledImage
                  source={{ uri: previewUri }}
                  className="absolute top-0 left-0 size-41 rounded-[100px]"
                  contentFit="cover"
                  cachePolicy="memory-disk"
                />
              ) : (
                <StyledUploadIcon className="absolute top-4 left-[57] -translate-x-1/2" />
              )}
              {uploading && (
                <View className="absolute top-0 left-0 size-41 rounded-[100px] bg-black/20 justify-center items-center">
                  <ActivityIndicator
                    colorClassName="accent-primary-400"
                    size={58}
                  />
                </View>
              )}
            </View>
          </View>

          <View className="size-10 rounded-full bg-primary-400 flex items-center justify-center top-0 right-0 absolute ">
            <StyledMaterialCommunityIcons
              name="camera-plus"
              size={20}
              colorClassName="accent-white/90"
            />
            <StyledMaterialIcons
              name="mode-edit"
              size={20}
              colorClassName="accent-white/90"
              className="hidden"
            />
            <StyledMaterialCommunityIcons
              name="check"
              size={20}
              colorClassName="accent-white/90"
              className="hidden"
            />
          </View>
        </Pressable>
        <ThemedText
          type="bodyLg"
          color={error ? "danger" : "muted"}
          weight="medium"
          className="mt-4 text-center max-w-56"
        >
          {error
            ? error
            : uploading
              ? "Wait a second, your photo is being uploaded."
              : hasAvatar
                ? "Looking good! Tap Next to continue."
                : "Add a photo so your contacts can recognise you."}
        </ThemedText>
      </View>
      <View className="px-safe-offset-6 pb-4 ">
        <ThemedButton
          label="Next"
          variant="primary"
          onPress={pushToHome}
          disabled={!canProceed}
          isLoading={uploading}
        />
      </View>
      <UploadModal
        modalVisible={modalVisible}
        setModalVisible={setModalVisible}
        onImageSelected={handleImageSelected}
      />
    </View>
  );
}
