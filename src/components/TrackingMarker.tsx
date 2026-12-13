import React, { forwardRef, useRef, useImperativeHandle, useState, useEffect } from 'react';
import { Animated, Easing, View, Platform } from 'react-native';
import { Marker, AnimatedRegion, type LatLng, type MapMarkerProps } from 'react-native-maps';
import { SvgCssUri } from 'react-native-svg/css';
import FastImage, { type Source } from 'react-native-fast-image';
import { Spinner, YStack } from 'tamagui';

const AnimatedMarker = Animated.createAnimatedComponent(Marker);
const ANCHOR = { x: 0.5, y: 0.5 };

export interface TrackingMarkerHandle {
    move: (latitude: number, longitude: number, duration?: number) => void;
    rotate: (heading: number, duration?: number) => void;
}

export interface TrackingMarkerProps {
    coordinate: LatLng;
    imageSource: Source | number;
    size?: { width: number; height: number };
    moveDuration?: number;
    initialRotation?: number;
    baseRotation?: number;
    rotationDuration?: number;
    onPress?: MapMarkerProps['onPress'];
    children?: React.ReactNode;
    mapBearing?: number;
    providerIsGoogle?: boolean;
    markerTitle?: string;
}

const TrackingMarker = forwardRef<TrackingMarkerHandle, TrackingMarkerProps>(
    (
        {
            coordinate,
            imageSource,
            size = { width: 50, height: 50 },
            moveDuration = 1000,
            initialRotation = 0,
            baseRotation = 0,
            rotationDuration = 500,
            onPress,
            children,
            mapBearing = 0,
            markerTitle,
        },
        ref
    ) => {
        const animatedRegion = useRef(
            new AnimatedRegion({
                latitude: coordinate.latitude,
                longitude: coordinate.longitude,
                latitudeDelta: 0.01,
                longitudeDelta: 0.01,
            })
        ).current;

        const [plainCoordinate, setPlainCoordinate] = useState({
            latitude: coordinate.latitude,
            longitude: coordinate.longitude,
        });

        useEffect(() => {
            const listener = animatedRegion.addListener((r) => {
                setPlainCoordinate({ latitude: r.latitude, longitude: r.longitude });
            });
            return () => animatedRegion.removeListener(listener);
        }, [animatedRegion]);

        const [heading, setHeading] = useState(initialRotation);
        const rotationAnim = useRef(new Animated.Value(initialRotation)).current;
        const currentRotation = useRef(initialRotation);

        useEffect(() => {
            const sub = rotationAnim.addListener(({ value }) => {
                currentRotation.current = value;
                const normalized = ((value % 360) + 360) % 360;
                setHeading(normalized);
            });
            return () => {
                rotationAnim.removeAllListeners();
                if (sub) rotationAnim.removeListener(sub);
            };
        }, [rotationAnim]);

        const normalizeTurn = (fromDeg, toDeg) => {
            let d = toDeg - fromDeg;
            if (Math.abs(d) > 180) d -= 360 * Math.sign(d);
            return fromDeg + d;
        };

        const move = (lat, lng, duration = moveDuration) => {
            animatedRegion
                .timing({
                    latitude: lat,
                    longitude: lng,
                    latitudeDelta: 0.01,
                    longitudeDelta: 0.01,
                    // AnimatedRegion sets toValue per axis internally.
                    toValue: lat,
                    duration,
                    easing: Easing.linear,
                    useNativeDriver: false,
                })
                .start();
        };

        const rotate = (newHeading, duration = rotationDuration) => {
            const current = currentRotation.current;
            const target = normalizeTurn(current, newHeading);
            Animated.timing(rotationAnim, {
                toValue: target,
                duration,
                easing: Easing.linear,
                useNativeDriver: false,
            }).start();
        };

        useImperativeHandle(ref, () => ({ move, rotate }));

        const [svgLoading, setSvgLoading] = useState(true);
        const [trackViews, setTrackViews] = useState(true);
        const svgUri = imageSource != null && typeof imageSource === 'object' && typeof imageSource.uri === 'string' && imageSource.uri.toLowerCase().endsWith('.svg') ? imageSource.uri : undefined;
        const isAndroid = Platform.OS === 'android';

        const hasChildren = !!children;
        useEffect(() => {
            if (svgLoading || hasChildren) {
                setTrackViews(true);
            } else {
                // On Android: Set to false quickly after SVG loads to allow children to render separately
                // On iOS: Can keep tracking longer
                const delay = isAndroid ? 300 : 500;
                const t = setTimeout(() => setTrackViews(false), delay);
                return () => clearTimeout(t);
            }
        }, [svgLoading, isAndroid, hasChildren]);

        const onSvgLoaded = () => {
            setSvgLoading(false);
        };

        const onSvgError = () => {
            setSvgLoading(false);
        };

        const onImageLoaded = () => {
            setSvgLoading(false);
        };

        // Native rotation for marker
        const nativeRotation = (((heading + baseRotation - mapBearing) % 360) + 360) % 360;
        // Child rotation for map bearing compensation (iOS only - breaks Android bitmap conversion)
        const childRotation = (((heading + baseRotation - mapBearing) % 360) + 360) % 360;

        return (
            <AnimatedMarker
                coordinate={plainCoordinate}
                title={markerTitle}
                onPress={onPress}
                anchor={ANCHOR}
                flat={true}
                rotation={nativeRotation}
                tracksViewChanges={trackViews}
            >
                {/* Android: SVG must be in fixed-size View WITHOUT transform */}
                {svgUri ? (
                    <View
                        style={{
                            width: size.width,
                            height: size.height,
                            alignItems: 'center',
                            justifyContent: 'center',
                            // iOS: Apply transform for map bearing compensation
                            // Android: No transform (breaks bitmap conversion)
                            ...(isAndroid ? {} : { transform: [{ rotate: `${childRotation}deg` }] }),
                        }}
                    >
                        <SvgCssUri uri={svgUri} width={size.width} height={size.height} onLoad={onSvgLoaded} onError={onSvgError} />
                        {svgLoading && (
                            <YStack
                                style={{
                                    position: 'absolute',
                                    inset: 0,
                                    justifyContent: 'center',
                                    alignItems: 'center',
                                }}
                            >
                                <Spinner color='$textPrimary' size='small' />
                            </YStack>
                        )}
                    </View>
                ) : (
                    <View
                        style={{
                            width: size.width,
                            height: size.height,
                            alignItems: 'center',
                            justifyContent: 'center',
                            // iOS: Apply transform for map bearing compensation
                            // Android: No transform (breaks bitmap conversion)
                            ...(isAndroid ? {} : { transform: [{ rotate: `${childRotation}deg` }] }),
                        }}
                    >
                        <FastImage source={imageSource} style={{ width: size.width, height: size.height }} resizeMode={FastImage.resizeMode.contain} onLoadEnd={onImageLoaded} />
                    </View>
                )}

                {children && (
                    <View
                        collapsable={false}
                        pointerEvents='box-none'
                        style={{
                            position: 'absolute',
                            top: size.height,
                            left: -(size.width / 2),
                            minWidth: 100,
                            maxWidth: 150,
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        {children}
                    </View>
                )}
            </AnimatedMarker>
        );
    }
);

export default TrackingMarker;
