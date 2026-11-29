package com.malek.prayertimes;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    // Native adhan alarm layer: must be registered before the bridge loads.
    registerPlugin(AdhanAlarmPlugin.class);
    super.onCreate(savedInstanceState);
  }
}
