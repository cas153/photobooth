# Photobooth Web App

## Overview

This app functions as a self-serve photobooth to be used during home parties as entertainment for guests.

The device will run on a touch-screen tablet, either iPad or Android. User-time interaction will be with a keyboardless touch device (keyboard features will be optionally shown with on-screen keyboard). Implement in a way that is largely cross-platform and can operate on device.

The guests will look at either the front-facing camera on the device or through an external usb connected webcam. Once they push "Take A Photo" — or automatically when the "auto-snap photos" setting is enabled — they will have a configurable snapshot countdown (default 3 seconds; e.g. 3-2-1 or 5-4-3-2-1) with one beep for each displayed number, then the photo 'snapshot' sound.

After taking a photo, they will be able to add stickers and filters (applied to the camera snapshot, not the replaced background or template frames) to the image or press "skip" to save or email (with an email picker).

## Detail: Project settings
The agents writing this project will initialize and commit their changes to a git repository that will be later committed by the human. The app will ideally be deployed by docker.

## Detail: App frontend and framework
The app framework and languages will use modern languages that best solve for the requirements: an ideal solution will work cross platform and make use of existing open source solutions for image processing (to avoid the effort of re-inventing the wheel).


## Detail: Theme Packs, Photo Collage Templates, and Background Selection
The booth will use theme packs for backgrounds, photo frames (foreground assets), and stickers. Initial theme packs: wedding, party, christmas, halloween, easter, birthday, graduation.

Guests will not select a background directly. After pressing "Start", they select a photo collage template from the active templates. A photo collage template is JSON-driven and defines 1–5 photo slots as x1,y1,x2,y2 rectangles mapped to the background base image's pixel dimensions, plus optional foreground frame elements with their own x1,y1,x2,y2 rectangles drawn on top. The guest takes one photo per slot in sequence, then applies stickers and effects, then shares or moves to the next guest. The selected template determines the theme and background.

The theme pack and collage template schema is documented in `docs/theme-packs.md` so human artists and image-generating AI agents can author new themes.

## Detail: After-photo taken - stickers
Stickers come from the active theme pack (or sticker packs in sub-folders under stickers/) and can be picked from on-screen and dragged to the photo (and selected/pinched/rotated -- click upper red X to delete selected sticker).

## Detail: After photo taken - Save/Email/Delete.
The user will be able to optionally enter their email address to send the phto to their phone. This mapping of email to photo id be saved in a json file on device for later sending.

## Details: Camera features
The app will use either the integrated front-facing camera or an external usb camera. The hero camera will start with the Sony A7Cii the Sony A7RIII, or the Sony ZV1 which I have available as physical test devices.

The camera needs to be able to be post-processed with optional foreground lightness or artistic color features. The background needs to be optionally replaced with static background images - initially with a color chroma key correction but ideally with a background model. Search for open-source solutions to this that are compatible with the framework and languages this app is written in.

## Details: Admin Page
There is an admin code for configuring the event: the admin password (default 0000), the menu appearance (title text, menu background, the button/text/highlight theme colors), and behaviors (turn on/off the ability to add filters and stickers, auto-snap photos, snapshot countdown length, active theme pack and collage templates), also the camera settings -- which camera source and relevant color filters on top of it. The admin settings are organized into three menu rows: Choose event (manage); Edit Event with tabs [ Attract Screen ] [ Guest Features ] [ Photo Templates ] [ View Photos ] [ Export Settings ]; and Global settings with tabs [ Camera ] [ Server ] [ Admin access ]. Photo Templates holds the photo-collage templates and the event's active sticker packs.

## Details: Post-event settings
Web services will upload to immich and send emails based off of backend configuration.

