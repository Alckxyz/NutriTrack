package com.alckxyz.nutritrack;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugins propios de NutriTrack (se registran antes de iniciar Capacitor)
        registerPlugin(WorkoutNotifyPlugin.class);
        registerPlugin(NativeAuthPlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        registerPlugin(FileExportPlugin.class);
        super.onCreate(savedInstanceState);
        // Barras del sistema con los colores de NutriTrack. Estilo "dark" = iconos blancos
        // (hora, batería...) para que se lean sobre el verde oscuro.
        int statusBarColor = ContextCompat.getColor(this, R.color.nutritrack_status_bar);
        int navBarColor = ContextCompat.getColor(this, R.color.nutritrack_navigation_bar);
        EdgeToEdge.enable(this,
                SystemBarStyle.dark(statusBarColor),
                SystemBarStyle.dark(navBarColor));
        // En Android 15+ la barra es siempre transparente y se ve lo que hay detrás:
        // pintamos el fondo de la ventana con el verde para que la barra salga de ese color.
        getWindow().getDecorView().setBackgroundColor(statusBarColor);

        // Botón Atrás: primero cierra lo que esté abierto en la web (ventanas, pestaña
        // Ejercicios; ver back-button.js). Si no queda nada, la app pasa a segundo plano
        // en vez de cerrarse, así al volver sigue donde estaba y no carga de cero.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    moveTaskToBack(true);
                }
            }
        });

        // Android 13+: hay que pedir permiso para mostrar notificaciones
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this,
                    new String[]{Manifest.permission.POST_NOTIFICATIONS}, 100);
        }
    }
}
