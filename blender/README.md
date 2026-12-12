# Motive Blender Bridge

Localhost HTTP JSON bridge (`127.0.0.1:8788`) for connecting Blender 4.x to Motive 3D Studio.

## Install & Usage
1. In Blender: **Edit > Preferences > Add-ons > Install...** and select `blender/motive_bridge.py`.
2. Enable **Motive Bridge** in the add-on list.
3. Open the 3D Viewport sidebar (`N` key) > **Motive** tab and click **Start Bridge**.
4. Click **Copy Token**, then paste it into Motive's **3D** tab and click **Connect**.
5. Headless test: `blender -b --python blender/test_bridge.py`
