package mg.battleroyale.game;

import android.content.res.AssetManager;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

/** AssetProvider qui lit les fichiers dans les assets de l'APK. */
public class AndroidAssetProvider implements LocalHttpServer.AssetProvider {
    private final AssetManager assets;

    public AndroidAssetProvider(AssetManager assets) {
        this.assets = assets;
    }

    @Override
    public byte[] load(String path) throws IOException {
        InputStream in = null;
        try {
            in = assets.open(path);
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] tmp = new byte[8192];
            int n;
            while ((n = in.read(tmp)) != -1) buf.write(tmp, 0, n);
            return buf.toByteArray();
        } catch (IOException e) {
            return null; // asset absent -> 404
        } finally {
            if (in != null) {
                try {
                    in.close();
                } catch (IOException ignored) {
                }
            }
        }
    }
}
