import { track } from "@/core/analytics";
import CameraCapture from "@/shared/components/CameraCapture";
import ThemedText from "@/shared/components/ThemedText";
import { logger } from "@/shared/utils/logger";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as MediaLibrary from "expo-media-library/legacy";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Dimensions,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { withUniwind } from "uniwind";

const StyledMaterialCommunityIcons = withUniwind(MaterialCommunityIcons);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const { height: SCREEN_HEIGHT } = Dimensions.get("window");
type PickedMeta = { width?: number; height?: number };

type ModalProps = {
  modalVisible: boolean;
  setModalVisible: (visible: boolean) => void;
  onImageSelected?: (uri: string, meta?: PickedMeta) => void;
};
const StyledImage = withUniwind(Image);

export default function UploadModal({
  modalVisible,
  setModalVisible,
  onImageSelected,
}: ModalProps) {
  const [mediaPermission, requestMediaPermission] =
    MediaLibrary.usePermissions();
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [recentPhotos, setRecentPhotos] = useState<MediaLibrary.Asset[]>([]);
  const [showCamera, setShowCamera] = useState(false);

  const [isRendered, setIsRendered] = useState(modalVisible);
  const translateY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;

  const loadRecentPhotos = useCallback(async () => {
    try {
      let perm = mediaPermission;
      let requested = false;
      if (!perm || perm.status !== "granted") {
        requested = true;
        perm = await requestMediaPermission();
      }
      setPermissionDenied(!perm.granted);
      if (requested) {
        const privileges = (perm as { accessPrivileges?: string })
          .accessPrivileges;
        track("permission_result", {
          permission_type: "photos",
          result: perm.granted
            ? privileges === "limited"
              ? "limited"
              : "granted"
            : perm.canAskAgain
              ? "denied"
              : "blocked",
        });
      }
      if (!perm.granted) return;

      const { assets } = await MediaLibrary.getAssetsAsync({
        mediaType: "photo",
        sortBy: "creationTime",
        first: 20,
      });
      setRecentPhotos(assets);
    } catch (err) {
      logger.warn("Failed to load recent photos", err);
    }
  }, [mediaPermission, requestMediaPermission]);

  useEffect(() => {
    if (modalVisible) {
      setIsRendered(true);
      loadRecentPhotos();
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          damping: 18,
          stiffness: 180,
          mass: 0.9,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: SCREEN_HEIGHT,
          duration: 220,
          useNativeDriver: true,
        }),
      ]).start(() => setIsRendered(false));
    }
  }, [modalVisible, backdropOpacity, translateY, loadRecentPhotos]);

  const handleClose = () => setModalVisible(false);
  const handlePickFromGallery = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.8,
      });
      if (result.canceled) return;
      const { uri, width, height } = result.assets[0];
      onImageSelected?.(uri, { width, height });
      handleClose();
    } catch (err) {
      logger.warn("Gallery pick failed", err);
      Alert.alert("Couldn't open your gallery", "Please try again.");
    }
  };

  const handleSelectRecent = async (asset: MediaLibrary.Asset) => {
    try {
      // asset.uri can be ph:// on iOS; localUri is a real file we can copy.
      const info = await MediaLibrary.getAssetInfoAsync(asset);
      onImageSelected?.(info.localUri ?? asset.uri, {
        width: asset.width,
        height: asset.height,
      });
      handleClose();
    } catch (err) {
      logger.warn("Recent photo select failed", err);
      Alert.alert("Couldn't use that photo", "Please pick another one.");
    }
  };
  return (
    <>
      <Modal
        visible={isRendered}
        animationType="none"
        transparent
        onRequestClose={handleClose}
        statusBarTranslucent
      >
        <AnimatedPressable
          className="flex-1 justify-end bg-neutral-900/40 p-6"
          style={{ opacity: backdropOpacity }}
          onPress={handleClose}
        >
          <Animated.View
            style={{ transform: [{ translateY }] }}
            className="w-full"
          >
            <Pressable className="w-full min-h-42 h-fit bg-white dark:bg-neutral-700 rounded-2xl pb-4">
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="flex-row pt-4 px-4 gap-3"
              >
                <Pressable
                  onPress={() => setShowCamera(true)}
                  className="items-center justify-center active:opacity-80 size-16 bg-neutral-900/40 rounded-lg"
                >
                  <StyledMaterialCommunityIcons
                    name="camera"
                    size={28}
                    className="text-white/90"
                  />
                </Pressable>

                {recentPhotos.map((asset) => (
                  <Pressable
                    accessibilityRole="button"
                    key={asset.id}
                    onPress={() => handleSelectRecent(asset)}
                    className="active:opacity-80 size-16 rounded-lg overflow-hidden bg-neutral-900/10"
                  >
                    <StyledImage
                      source={{ uri: asset.uri }}
                      className="size-16"
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      transition={200}
                    />
                  </Pressable>
                ))}
              </ScrollView>
              {permissionDenied && (
                <ThemedText className="px-4 pt-2 text-neutral-500 dark:text-neutral-300 text-body-sm">
                  Allow photo access in Settings to see recent photos, or choose
                  from your gallery below.
                </ThemedText>
              )}

              <View className="p-4 gap-2 mt-2">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowCamera(true)}
                  className="flex-row gap-4 active:opacity-80 h-10 items-center px-2"
                >
                  <StyledMaterialCommunityIcons
                    name="camera"
                    size={24}
                    className="text-primary-400"
                  />
                  <Text className="w-fit text-neutral-600 dark:text-white/90 text-body-lg font-display-medium">
                    Take Photo
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={handlePickFromGallery}
                  className="flex-row gap-4 active:opacity-80 h-10 items-center px-2"
                >
                  <StyledMaterialCommunityIcons
                    name="image"
                    size={24}
                    className="text-primary-400"
                  />
                  <Text className="w-fit text-neutral-600 dark:text-white/90 text-body-lg font-display-medium">
                    Choose From Gallery
                  </Text>
                </Pressable>
              </View>
            </Pressable>
          </Animated.View>
        </AnimatedPressable>
      </Modal>

      <CameraCapture
        visible={showCamera}
        onClose={() => setShowCamera(false)}
        onCapture={(uri, meta) => {
          setShowCamera(false);
          onImageSelected?.(uri, meta);
          handleClose();
        }}
      />
    </>
  );
}
