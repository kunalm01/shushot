# Face detection model

`blaze_face_short_range.tflite` is MediaPipe's BlazeFace short-range face detector (float16),
published by Google under the Apache License 2.0.

- Source: https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite
- Model card: https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector
- SHA-256: `b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f`

It is committed here because npm has no official package for it, and shushot must not fetch
anything from another origin at run time. The build copies it into `dist/vendor/models/`.
